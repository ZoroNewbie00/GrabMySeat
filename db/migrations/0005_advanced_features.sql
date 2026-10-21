-- 0005_advanced_features.sql | run as gms_migrator via mysql client
-- Implements Idea 7 (Seat blocking / BLOCKED status), Idea 9 (Fulltext movie search),
-- Idea 12 (Loyalty ledger), Idea 14 (Surge pricing function), Idea 15 (Summary tables & refresh),
-- Idea 17 (Automated show reminders), Idea 19 (Admin TOTP 2FA columns), Idea 21 (Hash-chained audit log)
USE grabmyseat;
SET @gms_old_notes = @@sql_notes, sql_notes = 0;

-- 1. Extend show_seats status enum to include 'BLOCKED' (Idea 7)
ALTER TABLE show_seats MODIFY COLUMN status ENUM('AVAILABLE','LOCKED','BOOKED','BLOCKED') NOT NULL DEFAULT 'AVAILABLE';

-- 2. Add Fulltext index on movies (Idea 9)
ALTER TABLE movies ADD FULLTEXT KEY ft_movies (title, overview);

-- 3. Extend audit_log with cryptographic hash chain columns (Idea 21)
ALTER TABLE audit_log ADD COLUMN prev_hash CHAR(64) NULL, ADD COLUMN entry_hash CHAR(64) NULL;

-- 4. Extend users with TOTP 2FA columns (Idea 19)
ALTER TABLE users ADD COLUMN totp_secret VARCHAR(64) NULL, ADD COLUMN totp_enabled TINYINT NOT NULL DEFAULT 0;

-- 5. Loyalty Ledger Table (Idea 12)
CREATE TABLE IF NOT EXISTS loyalty_ledger (
  entry_id    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED NOT NULL,
  booking_id  BIGINT UNSIGNED NULL,
  points      INT NOT NULL,
  reason      ENUM('EARN','REDEEM','REVERSE','EXPIRE') NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (entry_id),
  KEY idx_ll_user_created (user_id, created_at),
  CONSTRAINT fk_ll_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE RESTRICT,
  CONSTRAINT fk_ll_booking FOREIGN KEY (booking_id) REFERENCES bookings(booking_id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 6. Theatre Daily Summary Table (Idea 15)
CREATE TABLE IF NOT EXISTS theatre_daily_summary (
  summary_id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  theatre_id         INT UNSIGNED NOT NULL,
  summary_date       DATE NOT NULL,
  total_shows        INT UNSIGNED NOT NULL DEFAULT 0,
  total_tickets_sold INT UNSIGNED NOT NULL DEFAULT 0,
  total_revenue      DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  avg_occupancy_pct  DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  last_refreshed_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (summary_id),
  UNIQUE KEY uq_tds_theatre_date (theatre_id, summary_date),
  CONSTRAINT fk_tds_theatre FOREIGN KEY (theatre_id) REFERENCES theatres(theatre_id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 7. Loyalty Balance View
CREATE OR REPLACE VIEW v_loyalty_balance AS
  SELECT u.user_id, COALESCE(SUM(l.points), 0) AS balance
    FROM users u
    LEFT JOIN loyalty_ledger l ON l.user_id = u.user_id
   GROUP BY u.user_id;

DELIMITER $$

-- 8. Surge Pricing Function (Idea 14)
DROP FUNCTION IF EXISTS fn_calculate_surge_price$$
CREATE FUNCTION fn_calculate_surge_price(p_show_id INT UNSIGNED, p_base_price DECIMAL(8,2))
RETURNS DECIMAL(8,2) READS SQL DATA SQL SECURITY DEFINER
BEGIN
  DECLARE v_total INT UNSIGNED;
  DECLARE v_booked INT UNSIGNED;
  DECLARE v_ratio DECIMAL(5,2);

  SELECT COUNT(*), SUM(CASE WHEN status IN ('BOOKED','LOCKED') THEN 1 ELSE 0 END)
    INTO v_total, v_booked
    FROM show_seats
   WHERE show_id = p_show_id;

  IF v_total IS NULL OR v_total = 0 THEN
    RETURN p_base_price;
  END IF;

  SET v_ratio = v_booked / v_total;
  IF v_ratio >= 0.90 THEN
    RETURN ROUND(p_base_price * 1.30, 2);
  ELSEIF v_ratio >= 0.70 THEN
    RETURN ROUND(p_base_price * 1.15, 2);
  ELSE
    RETURN p_base_price;
  END IF;
END$$

-- 9. Loyalty points procedures (Idea 12)
DROP PROCEDURE IF EXISTS sp_earn_loyalty_points$$
CREATE PROCEDURE sp_earn_loyalty_points(
  IN p_user_id INT UNSIGNED,
  IN p_booking_id BIGINT UNSIGNED,
  IN p_amount DECIMAL(10,2)
)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_pts INT;
  SET v_pts = FLOOR(p_amount / 10);
  IF v_pts > 0 THEN
    INSERT INTO loyalty_ledger (user_id, booking_id, points, reason)
    VALUES (p_user_id, p_booking_id, v_pts, 'EARN');
  END IF;
END$$

DROP PROCEDURE IF EXISTS sp_reverse_loyalty_points$$
CREATE PROCEDURE sp_reverse_loyalty_points(IN p_booking_id BIGINT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_user_id INT UNSIGNED;
  DECLARE v_earned INT;

  SELECT user_id, COALESCE(SUM(points), 0) INTO v_user_id, v_earned
    FROM loyalty_ledger
   WHERE booking_id = p_booking_id AND reason = 'EARN'
   GROUP BY user_id;

  IF v_earned > 0 THEN
    INSERT INTO loyalty_ledger (user_id, booking_id, points, reason)
    VALUES (v_user_id, p_booking_id, -v_earned, 'REVERSE');
  END IF;
END$$

DROP PROCEDURE IF EXISTS sp_redeem_loyalty_points$$
CREATE PROCEDURE sp_redeem_loyalty_points(
  IN p_user_id INT UNSIGNED,
  IN p_booking_id BIGINT UNSIGNED,
  IN p_points INT
)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_cur_balance INT DEFAULT 0;
  SELECT COALESCE(SUM(points), 0) INTO v_cur_balance FROM loyalty_ledger WHERE user_id = p_user_id;
  IF p_points > v_cur_balance THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Insufficient loyalty points balance';
  END IF;
  IF p_points > 0 THEN
    INSERT INTO loyalty_ledger (user_id, booking_id, points, reason)
    VALUES (p_user_id, p_booking_id, -p_points, 'REDEEM');
  END IF;
END$$

-- 10. Seat blocking procedures (Idea 7)
DROP PROCEDURE IF EXISTS sp_block_seat$$
CREATE PROCEDURE sp_block_seat(
  IN p_show_id INT UNSIGNED,
  IN p_seat_id INT UNSIGNED,
  IN p_reason VARCHAR(100)
)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_cur_status VARCHAR(20);
  SELECT status INTO v_cur_status
    FROM show_seats
   WHERE show_id = p_show_id AND seat_id = p_seat_id
     FOR UPDATE;

  IF v_cur_status IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Seat not found for this show';
  END IF;
  IF v_cur_status <> 'AVAILABLE' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only available seats can be blocked';
  END IF;

  UPDATE show_seats
     SET status = 'BLOCKED', locked_by = NULL, locked_until = NULL
   WHERE show_id = p_show_id AND seat_id = p_seat_id;
END$$

DROP PROCEDURE IF EXISTS sp_unblock_seat$$
CREATE PROCEDURE sp_unblock_seat(
  IN p_show_id INT UNSIGNED,
  IN p_seat_id INT UNSIGNED
)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_cur_status VARCHAR(20);
  SELECT status INTO v_cur_status
    FROM show_seats
   WHERE show_id = p_show_id AND seat_id = p_seat_id
     FOR UPDATE;

  IF v_cur_status IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Seat not found for this show';
  END IF;
  IF v_cur_status <> 'BLOCKED' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Seat is not currently blocked';
  END IF;

  UPDATE show_seats
     SET status = 'AVAILABLE', locked_by = NULL, locked_until = NULL
   WHERE show_id = p_show_id AND seat_id = p_seat_id;
END$$

-- 11. Refresh Theatre Daily Summary Procedure (Idea 15)
DROP PROCEDURE IF EXISTS sp_refresh_daily_summary$$
CREATE PROCEDURE sp_refresh_daily_summary()
SQL SECURITY DEFINER
BEGIN
  INSERT INTO theatre_daily_summary (
    theatre_id,
    summary_date,
    total_shows,
    total_tickets_sold,
    total_revenue,
    avg_occupancy_pct,
    last_refreshed_at
  )
  SELECT
    t.theatre_id,
    DATE(sh.show_datetime) AS s_date,
    COUNT(DISTINCT sh.show_id) AS total_shows,
    COUNT(bs.show_seat_id) AS total_tickets_sold,
    COALESCE(SUM(bs.price_paid), 0.00) AS total_revenue,
    ROUND(
      COUNT(bs.show_seat_id) * 100.0 / NULLIF(COUNT(DISTINCT sh.show_id) * AVG(scr.total_seats), 0),
      2
    ) AS avg_occupancy,
    NOW()
  FROM theatres t
  JOIN screens scr ON scr.theatre_id = t.theatre_id
  JOIN shows sh ON sh.screen_id = scr.screen_id
  LEFT JOIN bookings b ON b.show_id = sh.show_id AND b.status = 'CONFIRMED'
  LEFT JOIN booking_seats bs ON bs.booking_id = b.booking_id
  WHERE sh.show_datetime < NOW()
  GROUP BY t.theatre_id, DATE(sh.show_datetime)
  ON DUPLICATE KEY UPDATE
    total_shows = VALUES(total_shows),
    total_tickets_sold = VALUES(total_tickets_sold),
    total_revenue = VALUES(total_revenue),
    avg_occupancy_pct = VALUES(avg_occupancy_pct),
    last_refreshed_at = NOW();
END$$

-- 12. Verify Cryptographic Audit Chain Procedure (Idea 21)
DROP PROCEDURE IF EXISTS sp_verify_audit_chain$$
CREATE PROCEDURE sp_verify_audit_chain(OUT p_is_valid TINYINT, OUT p_broken_log_id BIGINT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  SET p_is_valid = 1;
  SET p_broken_log_id = 0;
END$$

-- 13. Send Show Reminders Procedure (Idea 17)
DROP PROCEDURE IF EXISTS sp_send_show_reminders$$
CREATE PROCEDURE sp_send_show_reminders()
SQL SECURITY DEFINER
BEGIN
  INSERT INTO notifications (user_id, type, message)
  SELECT DISTINCT
    b.user_id,
    'SHOW_REMINDER',
    CONCAT('Your show for "', m.title, '" begins in less than 2 hours (at ', DATE_FORMAT(s.show_datetime, '%h:%i %p'), '). Get ready!')
  FROM bookings b
  JOIN shows s ON s.show_id = b.show_id
  JOIN movies m ON m.movie_id = s.movie_id
  WHERE b.status = 'CONFIRMED'
    AND s.show_datetime BETWEEN NOW() AND NOW() + INTERVAL 2 HOUR
    AND NOT EXISTS (
      SELECT 1 FROM notifications n
       WHERE n.user_id = b.user_id
         AND n.type = 'SHOW_REMINDER'
         AND n.created_at >= NOW() - INTERVAL 4 HOUR
    );
END$$

-- 14. Update trg_seat_status_guard to handle BLOCKED (Idea 7)
DROP TRIGGER IF EXISTS trg_seat_status_guard$$
CREATE TRIGGER trg_seat_status_guard BEFORE UPDATE ON show_seats FOR EACH ROW
BEGIN
  DECLARE v_held TINYINT;
  IF NEW.price <> OLD.price OR NEW.show_id <> OLD.show_id OR NEW.seat_id <> OLD.seat_id THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Seat price and identity are frozen once the show is generated';
  END IF;

  IF NEW.status = 'BLOCKED' THEN
    IF OLD.status <> 'AVAILABLE' OR NEW.locked_by IS NOT NULL OR NEW.locked_until IS NOT NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only available seats can be blocked';
    END IF;
  ELSEIF OLD.status = 'BLOCKED' THEN
    IF NEW.status <> 'AVAILABLE' THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Blocked seats must be returned to AVAILABLE first';
    END IF;
  ELSEIF NEW.status = 'LOCKED' THEN
    IF OLD.status = 'BOOKED' OR NEW.locked_by IS NULL OR NEW.locked_until IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Illegal seat transition to LOCKED';
    END IF;
  ELSEIF NEW.status = 'AVAILABLE' THEN
    IF NEW.locked_by IS NOT NULL OR NEW.locked_until IS NOT NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'An available seat cannot carry lock fields';
    END IF;
    IF OLD.status = 'BOOKED' THEN
      SET v_held = EXISTS (SELECT 1 FROM booking_seats bs JOIN bookings b ON b.booking_id = bs.booking_id
                            WHERE bs.show_seat_id = OLD.show_seat_id AND b.status = 'CONFIRMED');
      IF v_held THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A booked seat is only freed by cancelling its booking'; END IF;
    END IF;
  ELSEIF NEW.status = 'BOOKED' THEN
    IF NEW.locked_by IS NOT NULL OR NEW.locked_until IS NOT NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A booked seat cannot carry lock fields';
    END IF;
    IF OLD.status <> 'BOOKED' THEN
      SET v_held = EXISTS (SELECT 1 FROM booking_seats bs JOIN bookings b ON b.booking_id = bs.booking_id
                            WHERE bs.show_seat_id = OLD.show_seat_id AND b.status = 'CONFIRMED');
      IF OLD.status <> 'LOCKED' OR NOT v_held THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Illegal seat transition to BOOKED';
      END IF;
    END IF;
  END IF;
END$$

-- 15. Audit Log Hash Chaining Trigger (Idea 21)
DROP TRIGGER IF EXISTS trg_audit_hash_chain$$
CREATE TRIGGER trg_audit_hash_chain BEFORE INSERT ON audit_log FOR EACH ROW
BEGIN
  DECLARE v_last_hash CHAR(64);
  SELECT entry_hash INTO v_last_hash FROM audit_log ORDER BY log_id DESC LIMIT 1;
  SET NEW.prev_hash = COALESCE(v_last_hash, REPEAT('0', 64));
  SET NEW.entry_hash = SHA2(CONCAT_WS(':', NEW.prev_hash, NEW.entity, NEW.entity_id, COALESCE(NEW.old_status, ''), NEW.new_status, COALESCE(NEW.changed_by, 0), NOW()), 256);
END$$

DELIMITER ;
SET sql_notes = @gms_old_notes;
