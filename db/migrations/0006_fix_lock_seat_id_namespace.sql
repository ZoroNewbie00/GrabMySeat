-- The API sends show_seat_id values from v_seat_map. The original procedure
-- compared those values with show_seats.seat_id, so every lock request was
-- rejected as unavailable. Keep the public contract on show_seat_id.
DELIMITER $$

DROP PROCEDURE IF EXISTS sp_lock_seats$$
CREATE PROCEDURE sp_lock_seats(IN p_user_id INT UNSIGNED, IN p_show_id INT UNSIGNED, IN p_seat_ids JSON)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_done TINYINT DEFAULT 0;
  DECLARE v_seat BIGINT UNSIGNED;
  DECLARE v_n INT;
  DECLARE v_ssid BIGINT UNSIGNED;
  DECLARE v_st VARCHAR(10);
  DECLARE v_old_until DATETIME;
  DECLARE v_price DECIMAL(8,2);
  DECLARE v_failed VARCHAR(200) DEFAULT '';
  DECLARE v_msg VARCHAR(128);
  DECLARE v_now DATETIME;
  DECLARE v_until DATETIME;
  DECLARE v_booking BIGINT UNSIGNED;
  DECLARE v_old BIGINT UNSIGNED;
  DECLARE cur CURSOR FOR
    SELECT DISTINCT jt.show_seat_id
      FROM JSON_TABLE(
        p_seat_ids,
        '$[*]' COLUMNS (show_seat_id BIGINT UNSIGNED PATH '$' ERROR ON ERROR)
      ) jt
     ORDER BY jt.show_seat_id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;
  DECLARE EXIT HANDLER FOR 1062
  BEGIN
    ROLLBACK;
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'You already have a pending booking for this show';
  END;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_seat_ids IS NULL OR JSON_TYPE(p_seat_ids) <> 'ARRAY' OR JSON_LENGTH(p_seat_ids) = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Select at least one seat';
  END IF;
  IF JSON_LENGTH(p_seat_ids) > 10 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A booking cannot have more than 10 seats';
  END IF;

  COMMIT;
  SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
  START TRANSACTION;
  IF NOT EXISTS (
    SELECT 1 FROM shows
     WHERE show_id = p_show_id
       AND status = 'SCHEDULED'
       AND show_datetime > NOW()
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Show not found or not on sale';
  END IF;
  SET v_now = NOW();
  SET v_until = v_now + INTERVAL fn_lock_minutes() MINUTE;

  SELECT booking_id INTO v_old
    FROM bookings
   WHERE user_id = p_user_id
     AND show_id = p_show_id
     AND status = 'PENDING';
  IF v_old IS NOT NULL THEN
    SELECT booking_id INTO v_old
      FROM bookings
     WHERE booking_id = v_old
       AND status = 'PENDING'
     FOR UPDATE;
  END IF;
  IF v_old IS NOT NULL THEN
    IF EXISTS (
      SELECT 1
        FROM booking_seats bs
        JOIN show_seats ss ON ss.show_seat_id = bs.show_seat_id
       WHERE bs.booking_id = v_old
         AND ss.status = 'LOCKED'
         AND ss.locked_by = p_user_id
         AND ss.locked_until >= v_now
    ) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'You already have a pending booking for this show';
    END IF;
    UPDATE bookings SET status = 'EXPIRED' WHERE booking_id = v_old;
    DELETE FROM booking_seats WHERE booking_id = v_old;
  END IF;
  SET v_done = 0;

  INSERT INTO bookings (user_id, show_id, status, total_amount, ticket_code)
  VALUES (p_user_id, p_show_id, 'PENDING', 0, REPLACE(UUID(), '-', ''));
  SET v_booking = LAST_INSERT_ID();

  OPEN cur;
  seat_loop: LOOP
    FETCH cur INTO v_seat;
    IF v_done = 1 THEN LEAVE seat_loop; END IF;

    SELECT COUNT(*), MAX(show_seat_id), MAX(status), MAX(locked_until), MAX(price)
      INTO v_n, v_ssid, v_st, v_old_until, v_price
      FROM show_seats
     WHERE show_id = p_show_id
       AND show_seat_id = v_seat
     FOR UPDATE;

    IF v_n = 0 OR NOT (v_st = 'AVAILABLE' OR (v_st = 'LOCKED' AND v_old_until < v_now)) THEN
      SET v_failed = CONCAT(v_failed, IF(v_failed = '', '', ','), v_seat);
    ELSE
      UPDATE show_seats
         SET status = 'LOCKED', locked_by = p_user_id, locked_until = v_until
       WHERE show_seat_id = v_ssid;
      INSERT INTO booking_seats (booking_id, show_seat_id, price_paid)
      VALUES (v_booking, v_ssid, v_price);
    END IF;
  END LOOP;
  CLOSE cur;

  IF v_failed <> '' THEN
    SET v_msg = LEFT(CONCAT('Seats not available: ', v_failed), 128);
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
  END IF;

  UPDATE bookings
     SET total_amount = (SELECT SUM(price_paid) FROM booking_seats WHERE booking_id = v_booking)
   WHERE booking_id = v_booking;
  COMMIT;
  SELECT v_booking AS booking_id, v_until AS locked_until;
END$$

DELIMITER ;
