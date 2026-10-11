-- 0003_procedures.sql | run as gms_migrator via the mysql client (uses DELIMITER) | idempotent: DROP ... IF EXISTS + CREATE
-- Conventions: every procedure is SQL SECURITY DEFINER (runs with the migrator's rights; callers get EXECUTE only).
-- Every mutating procedure OWNS its transaction: START TRANSACTION + EXIT HANDLER (ROLLBACK; RESIGNAL) so it is atomic
-- from any client, including the mysql CLI in autocommit mode. START TRANSACTION inside a procedure first COMMITs any
-- transaction the caller had open, so callers must not rely on a surrounding transaction.
-- Error messages (SQLSTATE 45000) are the contract with backend/internal/dberr/dberr.go -- do not reword them casually.
USE grabmyseat;
-- Idempotent DROP/CREATE ... IF [NOT] EXISTS emit informational Notes (1305/1360) on a first apply; suppress NOTES only (never warnings/errors).
SET @gms_old_notes = @@sql_notes, sql_notes = 0;
DELIMITER $$

-- ═════════════════════════ FUNCTIONS (READS SQL DATA, not DETERMINISTIC: they read tables) ═════════════════════════

DROP FUNCTION IF EXISTS fn_lock_minutes$$
CREATE FUNCTION fn_lock_minutes() RETURNS INT READS SQL DATA SQL SECURITY DEFINER
BEGIN
  RETURN LEAST(60, GREATEST(1, COALESCE((SELECT CAST(setting_value AS UNSIGNED) FROM settings WHERE setting_key = 'lock_minutes'), 10)));
END$$

-- price = shows.base_price x seat_tiers.price_multiplier x pricing_rules.multiplier(day type, time band); 1.00 if no rule.
-- Day type: a date present in the holidays calendar is a HOLIDAY regardless of weekday (holiday beats weekend);
-- HOLIDAY x band must exist in pricing_rules or that band falls back to 1.00 — seed.sql inserts all four.
DROP FUNCTION IF EXISTS fn_calculate_price$$
CREATE FUNCTION fn_calculate_price(p_show_id INT UNSIGNED, p_tier_id INT UNSIGNED) RETURNS DECIMAL(8,2) READS SQL DATA SQL SECURITY DEFINER
BEGIN
  DECLARE v_dt DATETIME;  DECLARE v_base DECIMAL(8,2);  DECLARE v_tier DECIMAL(4,2);  DECLARE v_rule DECIMAL(4,2);
  DECLARE v_day VARCHAR(8);  DECLARE v_band VARCHAR(10);
  SELECT show_datetime, base_price INTO v_dt, v_base FROM shows WHERE show_id = p_show_id;
  SET v_tier = (SELECT price_multiplier FROM seat_tiers WHERE tier_id = p_tier_id);
  IF v_dt IS NULL OR v_tier IS NULL THEN RETURN NULL; END IF;
  SET v_day  = IF(EXISTS (SELECT 1 FROM holidays WHERE holiday_date = DATE(v_dt)), 'HOLIDAY',
                  IF(DAYOFWEEK(v_dt) IN (1, 7), 'WEEKEND', 'WEEKDAY'));
  SET v_band = CASE WHEN HOUR(v_dt) < 12 THEN 'MORNING' WHEN HOUR(v_dt) < 17 THEN 'AFTERNOON'
                    WHEN HOUR(v_dt) < 21 THEN 'EVENING' ELSE 'NIGHT' END;
  SET v_rule = COALESCE((SELECT multiplier FROM pricing_rules WHERE day_type = v_day AND time_band = v_band), 1.00);
  RETURN ROUND(v_base * v_tier * v_rule, 2);
END$$

-- Highest policy band whose threshold the remaining time still satisfies; 0 once the show has started.
DROP FUNCTION IF EXISTS fn_refund_percent$$
CREATE FUNCTION fn_refund_percent(p_booking_id BIGINT UNSIGNED) RETURNS TINYINT UNSIGNED READS SQL DATA SQL SECURITY DEFINER
BEGIN
  DECLARE v_hours DECIMAL(10,2);
  SET v_hours = (SELECT TIMESTAMPDIFF(MINUTE, NOW(), sh.show_datetime) / 60 FROM bookings b JOIN shows sh ON sh.show_id = b.show_id WHERE b.booking_id = p_booking_id);
  IF v_hours IS NULL THEN RETURN 0; END IF;
  RETURN COALESCE((SELECT refund_percent FROM refund_policies WHERE min_hours_before_show <= v_hours ORDER BY min_hours_before_show DESC LIMIT 1), 0);
END$$

-- Refund is a percentage of what was actually PAID (net of any coupon), taken from the append-only ledger.
DROP FUNCTION IF EXISTS fn_refund_amount$$
CREATE FUNCTION fn_refund_amount(p_booking_id BIGINT UNSIGNED) RETURNS DECIMAL(10,2) READS SQL DATA SQL SECURITY DEFINER
BEGIN
  RETURN ROUND(COALESCE((SELECT SUM(amount) FROM payments WHERE booking_id = p_booking_id AND status = 'SUCCESS'), 0)
               * fn_refund_percent(p_booking_id) / 100, 2);
END$$

-- ═════════════════════════ AUTH ═════════════════════════

DROP PROCEDURE IF EXISTS sp_register_user$$
CREATE PROCEDURE sp_register_user(IN p_name VARCHAR(100), IN p_email VARCHAR(150), IN p_password_hash VARCHAR(255), IN p_phone VARCHAR(20))
SQL SECURITY DEFINER
BEGIN
  -- Role is NOT a parameter: public registration can only ever create a CUSTOMER. Duplicate email raises 1062.
  INSERT INTO users (name, email, password_hash, phone, role) VALUES (p_name, LOWER(TRIM(p_email)), p_password_hash, p_phone, 'CUSTOMER');
  SELECT LAST_INSERT_ID() AS user_id;
END$$

DROP PROCEDURE IF EXISTS sp_get_user_for_login$$
CREATE PROCEDURE sp_get_user_for_login(IN p_email VARCHAR(150))
SQL SECURITY DEFINER
BEGIN
  -- Column order is what backend/internal/repository/customer.go scans (the plan listed 3 columns; the code needs 5).
  SELECT user_id, password_hash, name, email, role FROM users WHERE email = LOWER(TRIM(p_email));
END$$

-- Rotation: the family id comes from the application — login mints one (auth.NewRefreshFamily,
-- crypto/rand, 32 hex) and every rotated token passes the family of the token it consumed, so
-- reuse detection never depends on a timing window (Change Log #7). NULL is rejected by the
-- NOT NULL column, i.e. error 1048, which dberr maps to a 400.
DROP PROCEDURE IF EXISTS sp_store_refresh_token$$
CREATE PROCEDURE sp_store_refresh_token(IN p_user_id INT UNSIGNED, IN p_token_hash CHAR(64), IN p_expires_at DATETIME, IN p_family_id CHAR(32))
SQL SECURITY DEFINER
BEGIN
  INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at) VALUES (p_user_id, p_token_hash, p_family_id, p_expires_at);
END$$

-- A revoked token reads as "used" so a replayed logout/revoked cookie triggers the family kill-switch.
DROP PROCEDURE IF EXISTS sp_get_refresh_token$$
CREATE PROCEDURE sp_get_refresh_token(IN p_token_hash CHAR(64))
SQL SECURITY DEFINER
BEGIN
  SELECT rt.user_id, u.role, rt.family_id,
         IF(rt.revoked = 1, COALESCE(rt.used_at, rt.created_at), rt.used_at) AS used_at, rt.expires_at
    FROM refresh_tokens rt JOIN users u ON u.user_id = rt.user_id
   WHERE rt.token_hash = p_token_hash;
END$$

DROP PROCEDURE IF EXISTS sp_revoke_refresh_token$$
CREATE PROCEDURE sp_revoke_refresh_token(IN p_token_hash CHAR(64))
SQL SECURITY DEFINER
BEGIN
  UPDATE refresh_tokens SET revoked = 1, used_at = COALESCE(used_at, NOW()) WHERE token_hash = p_token_hash;
END$$

DROP PROCEDURE IF EXISTS sp_revoke_refresh_token_family$$
CREATE PROCEDURE sp_revoke_refresh_token_family(IN p_family_id CHAR(32))
SQL SECURITY DEFINER
BEGIN
  UPDATE refresh_tokens SET revoked = 1, used_at = COALESCE(used_at, NOW()) WHERE family_id = p_family_id;
END$$

-- ═════════════════════════ SECURITY AUDIT (the writers for login_attempts / security_events) ═════════════════════════

-- Every login attempt, successful or not: this is the brute-force evidence table, pruned after
-- 7 days by sp_release_expired_locks. The email is stored raw (it is the review key); the IP
-- arrives only as a SHA-256 hex hash computed in Go — the table never sees a literal address.
DROP PROCEDURE IF EXISTS sp_record_login_attempt$$
CREATE PROCEDURE sp_record_login_attempt(IN p_email VARCHAR(150), IN p_ip_hash CHAR(64), IN p_success TINYINT)
SQL SECURITY DEFINER
BEGIN
  INSERT INTO login_attempts (email, ip_hash, success) VALUES (LEFT(LOWER(TRIM(p_email)), 150), p_ip_hash, p_success);
END$$

-- One row per notable security decision. event_type is a short stable token from the app
-- (today: REFRESH_REPLAY, i.e. a consumed refresh token was presented again and its whole
-- family was revoked); detail is fixed app text, never free-form user input.
DROP PROCEDURE IF EXISTS sp_record_security_event$$
CREATE PROCEDURE sp_record_security_event(IN p_user_id INT UNSIGNED, IN p_event_type VARCHAR(40), IN p_detail VARCHAR(255), IN p_ip_hash CHAR(64))
SQL SECURITY DEFINER
BEGIN
  INSERT INTO security_events (user_id, event_type, detail, ip_hash) VALUES (p_user_id, p_event_type, LEFT(p_detail, 255), p_ip_hash);
END$$

-- Right-to-erasure: anonymise the person, keep every booking/payment row (financial records must survive).
DROP PROCEDURE IF EXISTS sp_delete_account$$
CREATE PROCEDURE sp_delete_account(IN p_user_id INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  IF (SELECT role FROM users WHERE user_id = p_user_id) IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'User not found'; END IF;
  IF (SELECT role FROM users WHERE user_id = p_user_id) = 'ADMIN' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Admin accounts cannot be self-deleted'; END IF;
  START TRANSACTION;
  UPDATE users SET name = 'Deleted user', email = CONCAT('deleted+', user_id, '@invalid.local'), phone = NULL,
                   password_hash = SHA2(RANDOM_BYTES(32), 256)       -- 64 hex chars is never a valid bcrypt hash: login is impossible
   WHERE user_id = p_user_id;
  UPDATE refresh_tokens SET revoked = 1, used_at = COALESCE(used_at, NOW()) WHERE user_id = p_user_id;
  DELETE FROM password_resets WHERE user_id = p_user_id;
  DELETE FROM notifications WHERE user_id = p_user_id;
  COMMIT;
END$$

-- ═════════════════════════ IDEMPOTENCY (supporting: the customer pool may not touch the table directly) ═════════════════════════

DROP PROCEDURE IF EXISTS sp_idem_claim$$
CREATE PROCEDURE sp_idem_claim(IN p_user_id INT UNSIGNED, IN p_endpoint VARCHAR(60), IN p_key CHAR(36), IN p_request_hash CHAR(64))
SQL SECURITY DEFINER
BEGIN
  INSERT INTO idempotency_keys (user_id, endpoint, idem_key, request_hash) VALUES (p_user_id, p_endpoint, p_key, p_request_hash);  -- dup -> 1062
END$$

DROP PROCEDURE IF EXISTS sp_idem_get$$
CREATE PROCEDURE sp_idem_get(IN p_user_id INT UNSIGNED, IN p_endpoint VARCHAR(60), IN p_key CHAR(36))
SQL SECURITY DEFINER
BEGIN
  SELECT response_status AS Status, response_body AS Body, request_hash AS RequestHash
    FROM idempotency_keys WHERE user_id = p_user_id AND endpoint = p_endpoint AND idem_key = p_key;
END$$

DROP PROCEDURE IF EXISTS sp_idem_complete$$
CREATE PROCEDURE sp_idem_complete(IN p_status SMALLINT, IN p_body JSON, IN p_user_id INT UNSIGNED, IN p_endpoint VARCHAR(60), IN p_key CHAR(36))
SQL SECURITY DEFINER
BEGIN
  UPDATE idempotency_keys SET response_status = p_status, response_body = p_body
   WHERE user_id = p_user_id AND endpoint = p_endpoint AND idem_key = p_key;
END$$

DROP PROCEDURE IF EXISTS sp_idem_release$$
CREATE PROCEDURE sp_idem_release(IN p_user_id INT UNSIGNED, IN p_endpoint VARCHAR(60), IN p_key CHAR(36))
SQL SECURITY DEFINER
BEGIN
  DELETE FROM idempotency_keys WHERE user_id = p_user_id AND endpoint = p_endpoint AND idem_key = p_key;
END$$

-- ═════════════════════════ SEAT LOCK: the headline transaction ═════════════════════════
-- Concurrency design: every contender for a seat takes the SAME row lock (SELECT ... FOR UPDATE on that show_seats row), in
-- ASCENDING seat_id order, one row at a time. Same order => no lock cycles => no deadlocks between overlapping requests.
-- The loser blocks for milliseconds, then reads the winner's committed state and gets 'Seats not available'.
-- FOR UPDATE rather than SKIP LOCKED: SKIP LOCKED would silently skip a seat mid-lock and could report a seat as missing when
-- it is merely being decided; waiting is shorter than the 15 s lock-wait timeout and gives the exact, final answer.
-- Rows are locked one by one (not one multi-row statement) because the lock ORDER of a single statement is the optimiser's
-- choice, not ours; an explicit loop over a sorted cursor is the only way to guarantee ascending order.
DROP PROCEDURE IF EXISTS sp_lock_seats$$
CREATE PROCEDURE sp_lock_seats(IN p_user_id INT UNSIGNED, IN p_show_id INT UNSIGNED, IN p_seat_ids JSON)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_done TINYINT DEFAULT 0;
  DECLARE v_seat INT UNSIGNED;
  DECLARE v_n INT;  DECLARE v_ssid BIGINT UNSIGNED;  DECLARE v_st VARCHAR(10);  DECLARE v_old_until DATETIME;  DECLARE v_price DECIMAL(8,2);
  DECLARE v_failed VARCHAR(200) DEFAULT '';  DECLARE v_msg VARCHAR(128);
  DECLARE v_now DATETIME;  DECLARE v_until DATETIME;  DECLARE v_booking BIGINT UNSIGNED;  DECLARE v_old BIGINT UNSIGNED;
  DECLARE cur CURSOR FOR
    SELECT DISTINCT jt.seat_id FROM JSON_TABLE(p_seat_ids, '$[*]' COLUMNS (seat_id INT UNSIGNED PATH '$' ERROR ON ERROR)) jt ORDER BY jt.seat_id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;
  -- Same user double-clicking: the loser trips uq_one_pending (1062) and gets the same friendly answer as the pre-check.
  DECLARE EXIT HANDLER FOR 1062 BEGIN ROLLBACK; SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'You already have a pending booking for this show'; END;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;

  IF p_seat_ids IS NULL OR JSON_TYPE(p_seat_ids) <> 'ARRAY' OR JSON_LENGTH(p_seat_ids) = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Select at least one seat';
  END IF;
  IF JSON_LENGTH(p_seat_ids) > 10 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A booking cannot have more than 10 seats';
  END IF;

  -- READ COMMITTED for this one transaction: correctness comes from RECORD locks (FOR UPDATE on exact rows), never from gap
  -- locks. Under REPEATABLE READ the shared next-key lock taken by the COUNT(*) inside trg_max_10_seats made adjacent new
  -- bookings deadlock at the supremum of booking_seats (reproduced: 3 of 24 sessions). SET TRANSACTION is illegal while a
  -- transaction is open, so any caller transaction is ended first (the Go layer opens an empty one around this CALL).
  COMMIT;
  SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
  START TRANSACTION;
  IF NOT EXISTS (SELECT 1 FROM shows WHERE show_id = p_show_id AND status = 'SCHEDULED' AND show_datetime > NOW()) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Show not found or not on sale';
  END IF;
  SET v_now = NOW();
  SET v_until = v_now + INTERVAL fn_lock_minutes() MINUTE;

  -- One pending booking per user per show (also enforced by uq_one_pending). A LIVE one blocks; a lapsed one is recycled.
  -- Plain read first, lock only a row that EXISTS: a FOR UPDATE on a missing row takes a GAP lock, and concurrent
  -- inserts into overlapping gaps deadlock each other (measured: 16 of 20 sessions died before this change).
  SELECT booking_id INTO v_old FROM bookings WHERE user_id = p_user_id AND show_id = p_show_id AND status = 'PENDING';
  IF v_old IS NOT NULL THEN
    SELECT booking_id INTO v_old FROM bookings WHERE booking_id = v_old AND status = 'PENDING' FOR UPDATE;   -- primary-key record lock
  END IF;
  IF v_old IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM booking_seats bs JOIN show_seats ss ON ss.show_seat_id = bs.show_seat_id
                WHERE bs.booking_id = v_old AND ss.status = 'LOCKED' AND ss.locked_by = p_user_id AND ss.locked_until >= v_now) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'You already have a pending booking for this show';
    END IF;
    UPDATE bookings SET status = 'EXPIRED' WHERE booking_id = v_old;
    DELETE FROM booking_seats WHERE booking_id = v_old;
  END IF;
  SET v_done = 0;   -- the SELECT INTO above may have tripped the NOT FOUND handler

  INSERT INTO bookings (user_id, show_id, status, total_amount, ticket_code)
  VALUES (p_user_id, p_show_id, 'PENDING', 0, REPLACE(UUID(), '-', ''));
  SET v_booking = LAST_INSERT_ID();

  OPEN cur;
  seat_loop: LOOP
    FETCH cur INTO v_seat;
    IF v_done = 1 THEN LEAVE seat_loop; END IF;
    -- Aggregate form always returns exactly one row, so it never trips NOT FOUND and never ends the loop early.
    SELECT COUNT(*), MAX(show_seat_id), MAX(status), MAX(locked_until), MAX(price)
      INTO v_n, v_ssid, v_st, v_old_until, v_price
      FROM show_seats WHERE show_id = p_show_id AND seat_id = v_seat FOR UPDATE;
    IF v_n = 0 OR NOT (v_st = 'AVAILABLE' OR (v_st = 'LOCKED' AND v_old_until < v_now)) THEN
      SET v_failed = CONCAT(v_failed, IF(v_failed = '', '', ','), v_seat);
    ELSE
      UPDATE show_seats SET status = 'LOCKED', locked_by = p_user_id, locked_until = v_until WHERE show_seat_id = v_ssid;
      INSERT INTO booking_seats (booking_id, show_seat_id, price_paid) VALUES (v_booking, v_ssid, v_price);   -- trg_max_10_seats
    END IF;
  END LOOP;
  CLOSE cur;

  IF v_failed <> '' THEN
    SET v_msg = LEFT(CONCAT('Seats not available: ', v_failed), 128);   -- MESSAGE_TEXT is capped at 128 chars
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;                   -- the EXIT handler rolls everything back
  END IF;

  UPDATE bookings SET total_amount = (SELECT SUM(price_paid) FROM booking_seats WHERE booking_id = v_booking) WHERE booking_id = v_booking;
  COMMIT;
  SELECT v_booking AS booking_id, v_until AS locked_until;
END$$

-- ═════════════════════════ RELEASE / EXPIRY / WAITLIST ═════════════════════════

-- Waitlist: for every show, notify the OLDEST waiting entry if enough seats of its tier are free. One entry per show per pass.
DROP PROCEDURE IF EXISTS sp_notify_waitlist$$
CREATE PROCEDURE sp_notify_waitlist()
SQL SECURITY DEFINER
BEGIN
  DECLARE v_now DATETIME DEFAULT NOW();
  UPDATE waitlist w
    JOIN (SELECT x.waitlist_id FROM (
            SELECT w2.waitlist_id,
                   ROW_NUMBER() OVER (PARTITION BY w2.show_id ORDER BY w2.created_at, w2.waitlist_id) AS rn,
                   (SELECT COUNT(*) FROM v_seat_status v JOIN seats s ON s.seat_id = v.seat_id
                     WHERE v.show_id = w2.show_id AND s.tier_id = w2.tier_id AND v.effective_status = 'AVAILABLE') AS free_seats,
                   w2.seats_wanted
              FROM waitlist w2 WHERE w2.status = 'WAITING') x
           WHERE x.rn = 1 AND x.free_seats >= x.seats_wanted) pick ON pick.waitlist_id = w.waitlist_id
     SET w.status = 'NOTIFIED', w.notified_at = v_now;
  INSERT INTO notifications (user_id, type, message)
  SELECT w.user_id, 'WAITLIST', CONCAT('Seats are available for ', m.title, ' on ', DATE_FORMAT(sh.show_datetime, '%d %b, %l:%i %p'), ' - book now before they go.')
    FROM waitlist w JOIN shows sh ON sh.show_id = w.show_id JOIN movies m ON m.movie_id = sh.movie_id
   WHERE w.status = 'NOTIFIED' AND w.notified_at = v_now;
END$$

-- Early release by the owner. Seats go back to AVAILABLE in one statement (status, locked_by, locked_until together).
DROP PROCEDURE IF EXISTS sp_release_my_lock$$
CREATE PROCEDURE sp_release_my_lock(IN p_user_id INT UNSIGNED, IN p_booking_id BIGINT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_status VARCHAR(10);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  SET v_status = (SELECT status FROM bookings WHERE booking_id = p_booking_id AND user_id = p_user_id FOR UPDATE);
  IF v_status IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Booking not found'; END IF;
  IF v_status <> 'PENDING' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only a pending booking can be released'; END IF;
  UPDATE show_seats ss JOIN booking_seats bs ON bs.show_seat_id = ss.show_seat_id
     SET ss.status = 'AVAILABLE', ss.locked_by = NULL, ss.locked_until = NULL
   WHERE bs.booking_id = p_booking_id AND ss.status = 'LOCKED' AND ss.locked_by = p_user_id;
  UPDATE bookings SET status = 'EXPIRED' WHERE booking_id = p_booking_id;
  DELETE FROM booking_seats WHERE booking_id = p_booking_id;
  COMMIT;
  CALL sp_notify_waitlist();
END$$

-- Called every minute by ev_release_expired_locks. Correctness never depends on it (v_seat_status already hides lapsed locks);
-- it only tidies state, retires dead PENDING bookings and wakes the waitlist. Idempotent: running it twice changes nothing.
DROP PROCEDURE IF EXISTS sp_release_expired_locks$$
CREATE PROCEDURE sp_release_expired_locks()
SQL SECURITY DEFINER
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  -- 1. a PENDING booking is dead once ANY of its seats is no longer validly locked by its owner
  UPDATE bookings b SET b.status = 'EXPIRED'
   WHERE b.status = 'PENDING'
     AND EXISTS (SELECT 1 FROM booking_seats bs JOIN show_seats ss ON ss.show_seat_id = bs.show_seat_id
                  WHERE bs.booking_id = b.booking_id
                    AND NOT (ss.status = 'LOCKED' AND ss.locked_by = b.user_id AND ss.locked_until >= NOW()));
  DELETE bs FROM booking_seats bs JOIN bookings b ON b.booking_id = bs.booking_id WHERE b.status = 'EXPIRED';
  -- 2. free every lapsed lock in one range scan on idx_ss_sweep
  UPDATE show_seats SET status = 'AVAILABLE', locked_by = NULL, locked_until = NULL WHERE status = 'LOCKED' AND locked_until < NOW();
  COMMIT;
  CALL sp_notify_waitlist();
END$$

DROP EVENT IF EXISTS ev_release_expired_locks$$
CREATE EVENT ev_release_expired_locks ON SCHEDULE EVERY 1 MINUTE DO CALL sp_release_expired_locks()$$

-- Housekeeping: idempotency keys live 24 h, login attempts 7 days, expired refresh/reset tokens 30 days.
DROP EVENT IF EXISTS ev_purge_old_rows$$
CREATE EVENT ev_purge_old_rows ON SCHEDULE EVERY 1 HOUR DO
BEGIN
  DELETE FROM idempotency_keys WHERE created_at < NOW() - INTERVAL 24 HOUR;
  DELETE FROM login_attempts   WHERE attempted_at < NOW() - INTERVAL 7 DAY;
  DELETE FROM refresh_tokens   WHERE expires_at < NOW() - INTERVAL 30 DAY;
  DELETE FROM password_resets  WHERE expires_at < NOW() - INTERVAL 30 DAY;
END$$

-- ═════════════════════════ BOOKING: food, confirm, cancel ═════════════════════════

-- Upsert one food line (quantity 0 removes it) and re-total the booking. Only the owner's PENDING booking.
DROP PROCEDURE IF EXISTS sp_add_food_to_booking$$
CREATE PROCEDURE sp_add_food_to_booking(IN p_user_id INT UNSIGNED, IN p_booking_id BIGINT UNSIGNED, IN p_item_id INT UNSIGNED, IN p_quantity TINYINT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_status VARCHAR(10);  DECLARE v_price DECIMAL(8,2);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  IF p_quantity > 10 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Food quantity must be between 0 and 10'; END IF;
  START TRANSACTION;
  SET v_status = (SELECT status FROM bookings WHERE booking_id = p_booking_id AND user_id = p_user_id FOR UPDATE);
  IF v_status IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Booking not found'; END IF;
  IF v_status <> 'PENDING' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Food can only be added to a pending booking'; END IF;
  IF p_quantity = 0 THEN
    DELETE FROM booking_food WHERE booking_id = p_booking_id AND item_id = p_item_id;
  ELSE
    SET v_price = (SELECT price FROM food_items WHERE item_id = p_item_id AND is_active = 1 AND available = 1);
    IF v_price IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Food item is not available'; END IF;
    INSERT INTO booking_food (booking_id, item_id, quantity, unit_price) VALUES (p_booking_id, p_item_id, p_quantity, v_price)
      ON DUPLICATE KEY UPDATE quantity = VALUES(quantity), unit_price = VALUES(unit_price);
  END IF;
  UPDATE bookings SET total_amount = (SELECT COALESCE(SUM(price_paid), 0) FROM booking_seats WHERE booking_id = p_booking_id)
                                   + (SELECT COALESCE(SUM(quantity * unit_price), 0) FROM booking_food WHERE booking_id = p_booking_id)
   WHERE booking_id = p_booking_id;
  COMMIT;
  SELECT total_amount FROM bookings WHERE booking_id = p_booking_id;
END$$

-- Confirm = verify lock -> total -> coupon (SAVEPOINT) -> payment ledger row -> CONFIRMED. One transaction.
-- A bad coupon is NOT an error: the coupon work rolls back to the savepoint, nothing is charged, the seats stay held, and the
-- row comes back with status PENDING and coupon_error set so the customer can retry without losing their seats.
DROP PROCEDURE IF EXISTS sp_confirm_booking$$
CREATE PROCEDURE sp_confirm_booking(IN p_user_id INT UNSIGNED, IN p_booking_id BIGINT UNSIGNED, IN p_coupon_code VARCHAR(20), IN p_method VARCHAR(20))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_status VARCHAR(10);  DECLARE v_ticket CHAR(32);  DECLARE v_show INT UNSIGNED;  DECLARE v_disc_old DECIMAL(10,2);
  DECLARE v_seats INT;  DECLARE v_valid INT;  DECLARE v_gross DECIMAL(10,2);  DECLARE v_disc DECIMAL(10,2) DEFAULT 0;
  DECLARE v_cid INT UNSIGNED;  DECLARE v_type VARCHAR(10);  DECLARE v_val DECIMAL(8,2);  DECLARE v_min DECIMAL(8,2);
  DECLARE v_max INT UNSIGNED;  DECLARE v_used INT UNSIGNED;  DECLARE v_from DATETIME;  DECLARE v_to DATETIME;  DECLARE v_act TINYINT;
  DECLARE v_err VARCHAR(30) DEFAULT NULL;  DECLARE v_coupon_id INT UNSIGNED DEFAULT NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;

  IF p_method IS NULL OR p_method NOT IN ('MOCK_UPI','MOCK_CARD','MOCK_WALLET') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Invalid payment method';
  END IF;
  START TRANSACTION;
  SELECT status, ticket_code, show_id, discount_amount INTO v_status, v_ticket, v_show, v_disc_old
    FROM bookings WHERE booking_id = p_booking_id AND user_id = p_user_id FOR UPDATE;
  IF v_status IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Booking not found'; END IF;
  IF v_status = 'CONFIRMED' THEN                         -- idempotent replay: same answer, no second charge
    COMMIT;
    SELECT p_booking_id AS booking_id, 'CONFIRMED' AS status, v_ticket AS ticket_code, v_disc_old AS discount, NULL AS coupon_error;
  ELSE
    IF v_status = 'EXPIRED' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Your lock has expired'; END IF;
    IF v_status <> 'PENDING' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Booking is not pending'; END IF;

    -- Every seat must still be locked by THIS user and not lapsed (locking read: nobody can re-take them while we pay).
    SELECT COUNT(*), COALESCE(SUM(ss.status = 'LOCKED' AND ss.locked_by = p_user_id AND ss.locked_until >= NOW()), 0)
      INTO v_seats, v_valid
      FROM booking_seats bs JOIN show_seats ss ON ss.show_seat_id = bs.show_seat_id WHERE bs.booking_id = p_booking_id FOR UPDATE;
    IF v_seats = 0 OR v_valid <> v_seats THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Your lock has expired'; END IF;

    SET v_gross = (SELECT COALESCE(SUM(price_paid), 0) FROM booking_seats WHERE booking_id = p_booking_id)
                + (SELECT COALESCE(SUM(quantity * unit_price), 0) FROM booking_food WHERE booking_id = p_booking_id);

    IF p_coupon_code IS NOT NULL AND p_coupon_code <> '' THEN
      SAVEPOINT before_coupon;
      coupon_block: BEGIN
        -- Safety net for races: duplicate redemption (1062) or the used_count CHECK (3819) undoes ONLY the coupon work.
        DECLARE EXIT HANDLER FOR 1062 BEGIN ROLLBACK TO SAVEPOINT before_coupon; SET v_err = 'COUPON_ALREADY_USED'; SET v_disc = 0; SET v_coupon_id = NULL; END;
        DECLARE EXIT HANDLER FOR 3819 BEGIN ROLLBACK TO SAVEPOINT before_coupon; SET v_err = 'COUPON_EXHAUSTED';    SET v_disc = 0; SET v_coupon_id = NULL; END;
        SELECT coupon_id, discount_type, discount_value, min_amount, max_uses, used_count, valid_from, valid_to, is_active
          INTO v_cid, v_type, v_val, v_min, v_max, v_used, v_from, v_to, v_act
          FROM coupons WHERE code = p_coupon_code FOR UPDATE;
        IF v_cid IS NULL THEN SET v_err = 'COUPON_INVALID'; LEAVE coupon_block; END IF;
        IF v_act = 0 OR NOW() < v_from OR NOW() > v_to THEN SET v_err = 'COUPON_EXPIRED'; LEAVE coupon_block; END IF;
        IF v_used >= v_max THEN SET v_err = 'COUPON_EXHAUSTED'; LEAVE coupon_block; END IF;
        IF v_gross < v_min THEN SET v_err = 'COUPON_MIN_AMOUNT'; LEAVE coupon_block; END IF;
        IF EXISTS (SELECT 1 FROM coupon_redemptions WHERE coupon_id = v_cid AND user_id = p_user_id) THEN SET v_err = 'COUPON_ALREADY_USED'; LEAVE coupon_block; END IF;
        SET v_disc = IF(v_type = 'FLAT', LEAST(v_val, v_gross), ROUND(v_gross * v_val / 100, 2));
        SET v_coupon_id = v_cid;
        INSERT INTO coupon_redemptions (coupon_id, user_id, booking_id) VALUES (v_cid, p_user_id, p_booking_id);
        UPDATE coupons SET used_count = used_count + 1 WHERE coupon_id = v_cid;
      END coupon_block;
    END IF;

    IF v_err IS NOT NULL THEN
      COMMIT;                                            -- nothing charged, seats still held
      SELECT p_booking_id AS booking_id, 'PENDING' AS status, NULL AS ticket_code, 0 AS discount, v_err AS coupon_error;
    ELSE
      INSERT INTO payments (booking_id, amount, method, status, txn_ref)
      VALUES (p_booking_id, v_gross - v_disc, p_method, 'SUCCESS', CONCAT('GMS', UPPER(HEX(RANDOM_BYTES(10)))));
      UPDATE bookings SET status = 'CONFIRMED', total_amount = v_gross, discount_amount = v_disc, coupon_id = v_coupon_id
       WHERE booking_id = p_booking_id;                  -- trg_booking_audit + trg_booking_confirmed flip the seats to BOOKED
      COMMIT;
      SELECT p_booking_id AS booking_id, 'CONFIRMED' AS status, v_ticket AS ticket_code, v_disc AS discount, NULL AS coupon_error;
    END IF;
  END IF;
END$$

-- Cancel = booking CANCELLED -> cancellations row (trg_cancellation_log frees the seats + audits) -> REFUNDED ledger row.
-- Order matters: trg_seat_status_guard only lets a BOOKED seat go back to AVAILABLE once no CONFIRMED booking holds it.
DROP PROCEDURE IF EXISTS sp_cancel_booking$$
CREATE PROCEDURE sp_cancel_booking(IN p_user_id INT UNSIGNED, IN p_booking_id BIGINT UNSIGNED, IN p_reason VARCHAR(200))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_status VARCHAR(10);  DECLARE v_start DATETIME;  DECLARE v_pct TINYINT UNSIGNED;  DECLARE v_refund DECIMAL(10,2);  DECLARE v_method VARCHAR(12);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  SELECT b.status, sh.show_datetime INTO v_status, v_start
    FROM bookings b JOIN shows sh ON sh.show_id = b.show_id WHERE b.booking_id = p_booking_id AND b.user_id = p_user_id FOR UPDATE;
  IF v_status IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Booking not found'; END IF;
  IF v_status = 'CANCELLED' THEN                         -- idempotent replay
    COMMIT;
    SELECT c.booking_id, 'CANCELLED' AS status, c.refund_amount, c.refund_percent FROM cancellations c WHERE c.booking_id = p_booking_id;
  ELSE
    IF v_status <> 'CONFIRMED' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only a confirmed booking can be cancelled'; END IF;
    IF v_start <= NOW() THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Show has already started'; END IF;
    SET v_pct = fn_refund_percent(p_booking_id);
    SET v_refund = fn_refund_amount(p_booking_id);
    SET v_method = (SELECT method FROM payments WHERE booking_id = p_booking_id AND status = 'SUCCESS' ORDER BY payment_id DESC LIMIT 1);
    UPDATE bookings SET status = 'CANCELLED' WHERE booking_id = p_booking_id;
    INSERT INTO cancellations (booking_id, refund_amount, refund_percent, reason) VALUES (p_booking_id, v_refund, v_pct, p_reason);
    IF v_refund > 0 THEN
      INSERT INTO payments (booking_id, amount, method, status, txn_ref)
      VALUES (p_booking_id, v_refund, v_method, 'REFUNDED', CONCAT('GMR', UPPER(HEX(RANDOM_BYTES(10)))));
    END IF;
    COMMIT;
    CALL sp_notify_waitlist();
    SELECT p_booking_id AS booking_id, 'CANCELLED' AS status, v_refund AS refund_amount, v_pct AS refund_percent;
  END IF;
END$$

-- ═════════════════════════ CUSTOMER READS (ownership enforced HERE, in SQL) ═════════════════════════
-- Wrong owner and non-existent booking both yield an EMPTY result set (the app renders both as the same 404).

DROP PROCEDURE IF EXISTS sp_user_bookings$$
CREATE PROCEDURE sp_user_bookings(IN p_user_id INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  SELECT booking_id, show_id, status, total_amount, starts_at, movie_title, theatre_name, seat_count, locked_until
    FROM v_user_booking_history WHERE user_id = p_user_id ORDER BY created_at DESC;
END$$

DROP PROCEDURE IF EXISTS sp_pending_booking$$
CREATE PROCEDURE sp_pending_booking(IN p_user_id INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  SELECT booking_id, show_id, status, total_amount, starts_at, movie_title, theatre_name, seat_count, locked_until
    FROM v_user_booking_history WHERE user_id = p_user_id AND status = 'PENDING' ORDER BY created_at DESC LIMIT 1;
END$$

DROP PROCEDURE IF EXISTS sp_booking_detail$$
CREATE PROCEDURE sp_booking_detail(IN p_booking_id BIGINT UNSIGNED, IN p_user_id INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  SELECT b.booking_id AS BookingID, b.show_id AS ShowID, b.status AS Status, b.total_amount AS TotalAmount,
         b.ticket_code AS TicketCode, b.checked_in AS CheckedIn, sh.show_datetime AS StartsAt, m.title AS MovieName,
         m.certificate AS Certificate, sc.name AS ScreenName, t.name AS TheatreName,
         (SELECT MIN(ss.locked_until) FROM show_seats ss JOIN booking_seats bs2 ON bs2.show_seat_id = ss.show_seat_id
           WHERE bs2.booking_id = b.booking_id AND b.status = 'PENDING' AND ss.status = 'LOCKED') AS LockedUntil
    FROM bookings b JOIN shows sh ON sh.show_id = b.show_id JOIN movies m ON m.movie_id = sh.movie_id
    JOIN screens sc ON sc.screen_id = sh.screen_id JOIN theatres t ON t.theatre_id = sc.theatre_id
   WHERE b.booking_id = p_booking_id AND b.user_id = p_user_id;
END$$

DROP PROCEDURE IF EXISTS sp_booking_seat_lines$$
CREATE PROCEDURE sp_booking_seat_lines(IN p_booking_id BIGINT UNSIGNED, IN p_user_id INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  SELECT s.row_label AS RowLabel, s.seat_number AS SeatNumber, tr.name AS TierName, bs.price_paid AS PricePaid
    FROM bookings b JOIN booking_seats bs ON bs.booking_id = b.booking_id
    JOIN show_seats ss ON ss.show_seat_id = bs.show_seat_id JOIN seats s ON s.seat_id = ss.seat_id JOIN seat_tiers tr ON tr.tier_id = s.tier_id
   WHERE b.booking_id = p_booking_id AND b.user_id = p_user_id ORDER BY s.row_label, s.seat_number;
END$$

DROP PROCEDURE IF EXISTS sp_booking_total$$
CREATE PROCEDURE sp_booking_total(IN p_booking_id BIGINT UNSIGNED, IN p_user_id INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  SELECT total_amount AS TotalAmount FROM bookings WHERE booking_id = p_booking_id AND user_id = p_user_id;
END$$

DROP PROCEDURE IF EXISTS sp_booking_payment$$
CREATE PROCEDURE sp_booking_payment(IN p_booking_id BIGINT UNSIGNED, IN p_user_id INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  SELECT p.status AS Status, p.amount AS Amount, p.txn_ref AS TxnRef
    FROM payments p JOIN bookings b ON b.booking_id = p.booking_id
   WHERE p.booking_id = p_booking_id AND b.user_id = p_user_id ORDER BY p.payment_id DESC LIMIT 1;
END$$

DROP PROCEDURE IF EXISTS sp_refund_preview$$
CREATE PROCEDURE sp_refund_preview(IN p_user_id INT UNSIGNED, IN p_booking_id BIGINT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  SELECT fn_refund_amount(b.booking_id) AS RefundAmount FROM bookings b
   WHERE b.booking_id = p_booking_id AND b.user_id = p_user_id AND b.status = 'CONFIRMED';
END$$

-- ═════════════════════════ ENGAGEMENT (customer) ═════════════════════════

DROP PROCEDURE IF EXISTS sp_join_waitlist$$
CREATE PROCEDURE sp_join_waitlist(IN p_user_id INT UNSIGNED, IN p_show_id INT UNSIGNED, IN p_tier_id INT UNSIGNED, IN p_seats_wanted TINYINT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_free INT;
  IF NOT EXISTS (SELECT 1 FROM shows WHERE show_id = p_show_id AND status = 'SCHEDULED' AND show_datetime > NOW()) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Show not found or not on sale';
  END IF;
  SET v_free = (SELECT COUNT(*) FROM v_seat_status v JOIN seats s ON s.seat_id = v.seat_id
                 WHERE v.show_id = p_show_id AND s.tier_id = p_tier_id AND v.effective_status = 'AVAILABLE');
  IF v_free >= p_seats_wanted THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Seats are still available - book them instead'; END IF;
  INSERT INTO waitlist (show_id, user_id, tier_id, seats_wanted) VALUES (p_show_id, p_user_id, p_tier_id, p_seats_wanted);  -- dup -> 1062
  SELECT LAST_INSERT_ID() AS waitlist_id;
END$$

DROP PROCEDURE IF EXISTS sp_leave_waitlist$$
CREATE PROCEDURE sp_leave_waitlist(IN p_user_id INT UNSIGNED, IN p_waitlist_id BIGINT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  DELETE FROM waitlist WHERE waitlist_id = p_waitlist_id AND user_id = p_user_id;
  SELECT ROW_COUNT() AS removed;
END$$

DROP PROCEDURE IF EXISTS sp_user_waitlist$$
CREATE PROCEDURE sp_user_waitlist(IN p_user_id INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  SELECT w.waitlist_id, w.show_id, m.title AS movie_title, w.seats_wanted, w.status,
         (SELECT COUNT(*) + 1 FROM waitlist w2 WHERE w2.show_id = w.show_id AND w2.status = 'WAITING' AND w2.waitlist_id < w.waitlist_id) AS position_in_queue
    FROM waitlist w JOIN shows sh ON sh.show_id = w.show_id JOIN movies m ON m.movie_id = sh.movie_id
   WHERE w.user_id = p_user_id ORDER BY w.created_at DESC;
END$$

DROP PROCEDURE IF EXISTS sp_user_notifications$$
CREATE PROCEDURE sp_user_notifications(IN p_user_id INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  SELECT notification_id, type, message, is_read, created_at FROM notifications WHERE user_id = p_user_id ORDER BY created_at DESC LIMIT 50;
END$$

DROP PROCEDURE IF EXISTS sp_mark_notification_read$$
CREATE PROCEDURE sp_mark_notification_read(IN p_user_id INT UNSIGNED, IN p_notification_id BIGINT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  UPDATE notifications SET is_read = 1 WHERE notification_id = p_notification_id AND user_id = p_user_id;
END$$

DROP PROCEDURE IF EXISTS sp_add_review$$
CREATE PROCEDURE sp_add_review(IN p_user_id INT UNSIGNED, IN p_movie_id INT UNSIGNED, IN p_rating TINYINT UNSIGNED, IN p_comment VARCHAR(1000))
SQL SECURITY DEFINER
BEGIN
  INSERT INTO reviews (user_id, movie_id, rating, comment) VALUES (p_user_id, p_movie_id, p_rating, p_comment);  -- trg_review_requires_booking
  SELECT LAST_INSERT_ID() AS review_id;
END$$

-- ═════════════════════════ ADMIN ═════════════════════════

-- Slots are fixed templates (11:00 / 15:00 / 19:30). Screens are partitioned between movies by (screen_id mod movie_count =
-- movie_id mod movie_count) so generating several movies never collides. Re-runnable: a slot that already exists is skipped.
DROP PROCEDURE IF EXISTS sp_generate_shows$$
CREATE PROCEDURE sp_generate_shows(IN p_movie_id INT UNSIGNED, IN p_days INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_done TINYINT DEFAULT 0;  DECLARE v_screen INT UNSIGNED;  DECLARE v_runtime SMALLINT UNSIGNED;  DECLARE v_movies INT;
  DECLARE v_day INT;  DECLARE v_slot INT;  DECLARE v_start DATETIME;  DECLARE v_show INT UNSIGNED;
  DECLARE cur CURSOR FOR SELECT sc.screen_id FROM screens sc JOIN theatres t ON t.theatre_id = sc.theatre_id
                          WHERE t.is_active = 1 AND MOD(sc.screen_id, v_movies) = MOD(p_movie_id, v_movies) ORDER BY sc.screen_id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; DROP TEMPORARY TABLE IF EXISTS tmp_generated; RESIGNAL; END;

  IF p_days IS NULL OR p_days < 1 OR p_days > 14 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Days must be between 1 and 14'; END IF;
  SET v_runtime = (SELECT runtime FROM movies WHERE movie_id = p_movie_id AND is_active = 1);
  IF v_runtime IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Movie not found or inactive'; END IF;
  SET v_movies = GREATEST(1, (SELECT COUNT(*) FROM movies WHERE is_active = 1));

  DROP TEMPORARY TABLE IF EXISTS tmp_generated;
  CREATE TEMPORARY TABLE tmp_generated (show_id INT UNSIGNED, seats INT);
  START TRANSACTION;
  OPEN cur;
  screen_loop: LOOP
    FETCH cur INTO v_screen;
    IF v_done = 1 THEN LEAVE screen_loop; END IF;
    SET v_day = 1;
    WHILE v_day <= p_days DO
      SET v_slot = 0;
      WHILE v_slot < 3 DO
        SET v_start = TIMESTAMP(CURDATE() + INTERVAL v_day DAY, ELT(v_slot + 1, '11:00:00', '15:00:00', '19:30:00'));
        IF NOT EXISTS (SELECT 1 FROM shows WHERE screen_id = v_screen AND show_datetime < v_start + INTERVAL (v_runtime + 20) MINUTE
                          AND end_datetime > v_start) THEN
          INSERT INTO shows (movie_id, screen_id, show_datetime, duration_min, base_price) VALUES (p_movie_id, v_screen, v_start, v_runtime + 20, 250.00);
          SET v_show = LAST_INSERT_ID();
          INSERT INTO show_seats (show_id, seat_id, price)
            SELECT v_show, s.seat_id, fn_calculate_price(v_show, s.tier_id) FROM seats s WHERE s.screen_id = v_screen;
          INSERT INTO tmp_generated VALUES (v_show, ROW_COUNT());
        END IF;
        SET v_slot = v_slot + 1;
      END WHILE;
      SET v_day = v_day + 1;
    END WHILE;
  END LOOP;
  CLOSE cur;
  COMMIT;
  SELECT show_id, seats FROM tmp_generated ORDER BY show_id;
  DROP TEMPORARY TABLE tmp_generated;
END$$

-- Door scan. Strict rule: confirmed, not already checked in, inside [show-2h, show end]. The affected-row count IS the answer
-- (0 = invalid / already used / cancelled / outside window); the single UPDATE makes double entry impossible even under a race.
DROP PROCEDURE IF EXISTS sp_scan_ticket$$
CREATE PROCEDURE sp_scan_ticket(IN p_ticket_code CHAR(32))
SQL SECURITY DEFINER
BEGIN
  UPDATE bookings b JOIN shows s ON s.show_id = b.show_id SET b.checked_in = 1
   WHERE b.ticket_code = p_ticket_code AND b.status = 'CONFIRMED' AND b.checked_in = 0
     AND NOW() BETWEEN s.show_datetime - INTERVAL 2 HOUR AND s.end_datetime;
END$$

-- Cursor walks every theatre and writes one summary row each; revenue is NET (SUCCESS minus REFUNDED) for shows on p_day.
DROP PROCEDURE IF EXISTS sp_daily_revenue_report$$
CREATE PROCEDURE sp_daily_revenue_report(IN p_day DATE)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_done TINYINT DEFAULT 0;  DECLARE v_tid INT UNSIGNED;  DECLARE v_tname VARCHAR(120);
  DECLARE v_rev DECIMAL(12,2);  DECLARE v_tix INT;
  DECLARE cur CURSOR FOR SELECT theatre_id, name FROM theatres ORDER BY name;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;
  DROP TEMPORARY TABLE IF EXISTS tmp_report;
  CREATE TEMPORARY TABLE tmp_report (report_day DATE, theatre_name VARCHAR(120), revenue DECIMAL(12,2), tickets INT);
  OPEN cur;
  t_loop: LOOP
    FETCH cur INTO v_tid, v_tname;
    IF v_done = 1 THEN LEAVE t_loop; END IF;
    SELECT COALESCE(SUM(CASE p.status WHEN 'SUCCESS' THEN p.amount WHEN 'REFUNDED' THEN -p.amount ELSE 0 END), 0) INTO v_rev
      FROM payments p JOIN bookings b ON b.booking_id = p.booking_id JOIN shows sh ON sh.show_id = b.show_id
      JOIN screens sc ON sc.screen_id = sh.screen_id
     WHERE sc.theatre_id = v_tid AND DATE(sh.show_datetime) = p_day;
    SELECT COUNT(*) INTO v_tix FROM booking_seats bs JOIN bookings b ON b.booking_id = bs.booking_id AND b.status = 'CONFIRMED'
      JOIN shows sh ON sh.show_id = b.show_id JOIN screens sc ON sc.screen_id = sh.screen_id
     WHERE sc.theatre_id = v_tid AND DATE(sh.show_datetime) = p_day;
    INSERT INTO tmp_report VALUES (p_day, v_tname, v_rev, v_tix);
  END LOOP;
  CLOSE cur;
  SELECT report_day, theatre_name, revenue, tickets FROM tmp_report ORDER BY revenue DESC, theatre_name;
  DROP TEMPORARY TABLE tmp_report;
END$$

-- Admin cancels a show: every CONFIRMED booking is refunded 100% and cancelled, every PENDING one is expired, seats freed.
DROP PROCEDURE IF EXISTS sp_cancel_show$$
CREATE PROCEDURE sp_cancel_show(IN p_show_id INT UNSIGNED, IN p_reason VARCHAR(200))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_done TINYINT DEFAULT 0;  DECLARE v_bid BIGINT UNSIGNED;  DECLARE v_uid INT UNSIGNED;  DECLARE v_st VARCHAR(10);
  DECLARE v_paid DECIMAL(10,2);  DECLARE v_method VARCHAR(12);  DECLARE v_title VARCHAR(200);  DECLARE v_n INT DEFAULT 0;
  DECLARE cur CURSOR FOR SELECT booking_id, user_id, status FROM bookings WHERE show_id = p_show_id AND status IN ('PENDING','CONFIRMED') ORDER BY booking_id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  SET v_title = (SELECT m.title FROM shows s JOIN movies m ON m.movie_id = s.movie_id WHERE s.show_id = p_show_id AND s.status = 'SCHEDULED' FOR UPDATE);
  IF v_title IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Show not found or already cancelled'; END IF;
  UPDATE shows SET status = 'CANCELLED' WHERE show_id = p_show_id;
  SET v_done = 0;
  OPEN cur;
  b_loop: LOOP
    FETCH cur INTO v_bid, v_uid, v_st;
    IF v_done = 1 THEN LEAVE b_loop; END IF;
    IF v_st = 'CONFIRMED' THEN
      SET v_paid = COALESCE((SELECT SUM(amount) FROM payments WHERE booking_id = v_bid AND status = 'SUCCESS'), 0);
      SET v_method = (SELECT method FROM payments WHERE booking_id = v_bid AND status = 'SUCCESS' ORDER BY payment_id DESC LIMIT 1);
      UPDATE bookings SET status = 'CANCELLED' WHERE booking_id = v_bid;
      INSERT INTO cancellations (booking_id, refund_amount, refund_percent, reason) VALUES (v_bid, v_paid, 100, LEFT(CONCAT('Show cancelled: ', COALESCE(p_reason, '')), 200));
      IF v_paid > 0 THEN
        INSERT INTO payments (booking_id, amount, method, status, txn_ref) VALUES (v_bid, v_paid, v_method, 'REFUNDED', CONCAT('GMR', UPPER(HEX(RANDOM_BYTES(10)))));
      END IF;
    ELSE
      UPDATE bookings SET status = 'EXPIRED' WHERE booking_id = v_bid;
      DELETE FROM booking_seats WHERE booking_id = v_bid;
    END IF;
    INSERT INTO notifications (user_id, type, message) VALUES (v_uid, 'SHOW_CANCELLED', LEFT(CONCAT(v_title, ' show was cancelled. Any payment is refunded in full.'), 255));
    SET v_n = v_n + 1;
  END LOOP;
  CLOSE cur;
  UPDATE show_seats SET status = 'AVAILABLE', locked_by = NULL, locked_until = NULL WHERE show_id = p_show_id AND status = 'LOCKED';
  COMMIT;
  SELECT p_show_id AS show_id, v_n AS bookings_affected;
END$$

-- Self-audit: each SELECT returns the offending ids; an empty result = healthy. Columns: subject_id, problem.
DROP PROCEDURE IF EXISTS sp_check_integrity$$
CREATE PROCEDURE sp_check_integrity()
SQL SECURITY DEFINER
BEGIN
  SELECT ss.show_seat_id AS subject_id, 'BOOKED_WITHOUT_CONFIRMED_BOOKING' AS problem
    FROM show_seats ss WHERE ss.status = 'BOOKED'
     AND NOT EXISTS (SELECT 1 FROM booking_seats bs JOIN bookings b ON b.booking_id = bs.booking_id AND b.status = 'CONFIRMED' WHERE bs.show_seat_id = ss.show_seat_id)
  UNION ALL
  SELECT bs.show_seat_id, 'SEAT_IN_MULTIPLE_CONFIRMED_BOOKINGS'
    FROM booking_seats bs JOIN bookings b ON b.booking_id = bs.booking_id AND b.status = 'CONFIRMED' GROUP BY bs.show_seat_id HAVING COUNT(*) > 1
  UNION ALL
  SELECT b.booking_id, 'CONFIRMED_SEAT_NOT_BOOKED'
    FROM bookings b JOIN booking_seats bs ON bs.booking_id = b.booking_id JOIN show_seats ss ON ss.show_seat_id = bs.show_seat_id
   WHERE b.status = 'CONFIRMED' AND ss.status <> 'BOOKED'
  UNION ALL
  SELECT ss.show_seat_id, 'LOCK_WITHOUT_OWNER_OR_EXPIRY'
    FROM show_seats ss WHERE ss.status = 'LOCKED' AND (ss.locked_by IS NULL OR ss.locked_until IS NULL)
  UNION ALL
  SELECT ss.show_seat_id, 'NON_LOCKED_WITH_LOCK_FIELDS'
    FROM show_seats ss WHERE ss.status <> 'LOCKED' AND (ss.locked_by IS NOT NULL OR ss.locked_until IS NOT NULL)
  UNION ALL
  SELECT b.booking_id, 'BOOKING_TOTAL_MISMATCH'
    FROM bookings b WHERE b.status IN ('PENDING','CONFIRMED')
     AND b.total_amount <> (SELECT COALESCE(SUM(price_paid), 0) FROM booking_seats WHERE booking_id = b.booking_id)
                         + (SELECT COALESCE(SUM(quantity * unit_price), 0) FROM booking_food WHERE booking_id = b.booking_id)
  UNION ALL
  SELECT b.booking_id, 'CONFIRMED_PAYMENT_MISMATCH'
    FROM bookings b WHERE b.status IN ('CONFIRMED','CANCELLED')
     AND b.total_amount - b.discount_amount <> (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE booking_id = b.booking_id AND status = 'SUCCESS')
  UNION ALL
  SELECT c.coupon_id, 'COUPON_USED_COUNT_DRIFT'
    FROM coupons c WHERE c.used_count <> (SELECT COUNT(*) FROM coupon_redemptions WHERE coupon_id = c.coupon_id)
  UNION ALL
  SELECT sc.screen_id, 'SCREEN_SEAT_COUNT_DRIFT'
    FROM screens sc WHERE sc.total_seats <> (SELECT COUNT(*) FROM seats WHERE screen_id = sc.screen_id)
  UNION ALL
  SELECT sh.show_id, 'SHOW_SEAT_COUNT_DRIFT'
    FROM shows sh JOIN screens sc ON sc.screen_id = sh.screen_id
   WHERE (SELECT COUNT(*) FROM show_seats WHERE show_id = sh.show_id) <> sc.total_seats;
END$$

DELIMITER ;
SET sql_notes = @gms_old_notes;
