-- 0004_triggers.sql | run as gms_migrator via the mysql client (uses DELIMITER) | idempotent: DROP TRIGGER IF EXISTS + CREATE
-- Triggers are the last line of defence: they hold even for a client that bypasses every procedure.
-- Messages contain the keywords backend/internal/dberr/dberr.go maps ("more than 10", "overlap", "append-only", "requires a confirmed booking").
USE grabmyseat;
-- Idempotent DROP/CREATE ... IF [NOT] EXISTS emit informational Notes (1305/1360) on a first apply; suppress NOTES only (never warnings/errors).
SET @gms_old_notes = @@sql_notes, sql_notes = 0;
DELIMITER $$

-- ───────────── booking_seats ─────────────
DROP TRIGGER IF EXISTS trg_max_10_seats$$
CREATE TRIGGER trg_max_10_seats BEFORE INSERT ON booking_seats FOR EACH ROW
BEGIN
  IF (SELECT COUNT(*) FROM booking_seats WHERE booking_id = NEW.booking_id) >= 10 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A booking cannot have more than 10 seats';
  END IF;
END$$

-- ───────────── bookings ─────────────
DROP TRIGGER IF EXISTS trg_booking_audit$$
CREATE TRIGGER trg_booking_audit AFTER UPDATE ON bookings FOR EACH ROW
BEGIN
  IF OLD.status <> NEW.status THEN
    INSERT INTO audit_log (entity, entity_id, old_status, new_status, changed_by)
    VALUES ('booking', NEW.booking_id, OLD.status, NEW.status, NEW.user_id);   -- actor = the booking's owner (no per-request identity inside MySQL)
  END IF;
END$$

-- PENDING -> CONFIRMED is what turns the held seats into BOOKED, atomically with the status change.
DROP TRIGGER IF EXISTS trg_booking_confirmed$$
CREATE TRIGGER trg_booking_confirmed AFTER UPDATE ON bookings FOR EACH ROW
BEGIN
  IF OLD.status = 'PENDING' AND NEW.status = 'CONFIRMED' THEN
    UPDATE show_seats ss JOIN booking_seats bs ON bs.show_seat_id = ss.show_seat_id
       SET ss.status = 'BOOKED', ss.locked_by = NULL, ss.locked_until = NULL
     WHERE bs.booking_id = NEW.booking_id;
  END IF;
END$$

-- ───────────── show_seats: the state machine ─────────────
--   AVAILABLE -> LOCKED   (owner + expiry both set)        LOCKED -> LOCKED     (re-lock after expiry / by a new owner)
--   LOCKED    -> AVAILABLE (owner + expiry both cleared)    LOCKED -> BOOKED     (only while a CONFIRMED booking holds the seat)
--   BOOKED    -> AVAILABLE (only once NO CONFIRMED booking holds it, i.e. after cancellation)
-- Everything else (AVAILABLE->BOOKED, BOOKED->LOCKED, a lock without owner...) is rejected.
DROP TRIGGER IF EXISTS trg_seat_status_guard$$
CREATE TRIGGER trg_seat_status_guard BEFORE UPDATE ON show_seats FOR EACH ROW
BEGIN
  DECLARE v_held TINYINT;
  IF NEW.price <> OLD.price OR NEW.show_id <> OLD.show_id OR NEW.seat_id <> OLD.seat_id THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Seat price and identity are frozen once the show is generated';
  END IF;
  IF NEW.status = 'LOCKED' THEN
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
    IF OLD.status <> 'BOOKED' THEN                       -- the transition itself
      SET v_held = EXISTS (SELECT 1 FROM booking_seats bs JOIN bookings b ON b.booking_id = bs.booking_id
                            WHERE bs.show_seat_id = OLD.show_seat_id AND b.status = 'CONFIRMED');
      IF OLD.status <> 'LOCKED' OR NOT v_held THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Illegal seat transition to BOOKED';
      END IF;
    END IF;
  END IF;
END$$

-- ───────────── cancellations: audit + release the seats ─────────────
DROP TRIGGER IF EXISTS trg_cancellation_log$$
CREATE TRIGGER trg_cancellation_log AFTER INSERT ON cancellations FOR EACH ROW
BEGIN
  INSERT INTO audit_log (entity, entity_id, old_status, new_status, changed_by)
  VALUES ('cancellation', NEW.cancellation_id, NULL, 'CANCELLED', (SELECT user_id FROM bookings WHERE booking_id = NEW.booking_id));
  UPDATE show_seats ss JOIN booking_seats bs ON bs.show_seat_id = ss.show_seat_id
     SET ss.status = 'AVAILABLE', ss.locked_by = NULL, ss.locked_until = NULL
   WHERE bs.booking_id = NEW.booking_id AND ss.status = 'BOOKED';
END$$

-- ───────────── append-only tables ─────────────
DROP TRIGGER IF EXISTS trg_audit_no_update$$
CREATE TRIGGER trg_audit_no_update BEFORE UPDATE ON audit_log FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_log is append-only'; END$$
DROP TRIGGER IF EXISTS trg_audit_no_delete$$
CREATE TRIGGER trg_audit_no_delete BEFORE DELETE ON audit_log FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_log is append-only'; END$$

DROP TRIGGER IF EXISTS trg_payments_no_update$$
CREATE TRIGGER trg_payments_no_update BEFORE UPDATE ON payments FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'payments is append-only'; END$$
DROP TRIGGER IF EXISTS trg_payments_no_delete$$
CREATE TRIGGER trg_payments_no_delete BEFORE DELETE ON payments FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'payments is append-only'; END$$

DROP TRIGGER IF EXISTS trg_cancellations_no_update$$
CREATE TRIGGER trg_cancellations_no_update BEFORE UPDATE ON cancellations FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'cancellations is append-only'; END$$
DROP TRIGGER IF EXISTS trg_cancellations_no_delete$$
CREATE TRIGGER trg_cancellations_no_delete BEFORE DELETE ON cancellations FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'cancellations is append-only'; END$$

-- ───────────── reviews ─────────────
DROP TRIGGER IF EXISTS trg_review_requires_booking$$
CREATE TRIGGER trg_review_requires_booking BEFORE INSERT ON reviews FOR EACH ROW
BEGIN
  IF NOT EXISTS (SELECT 1 FROM bookings b JOIN shows s ON s.show_id = b.show_id
                  WHERE b.user_id = NEW.user_id AND s.movie_id = NEW.movie_id AND b.status = 'CONFIRMED') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Review requires a confirmed booking for this movie';
  END IF;
END$$

-- ───────────── shows: no two live shows overlap on one screen ─────────────
-- end_datetime is a generated column and is not yet computed inside a BEFORE trigger, so it is rebuilt from the inputs.
-- The screens row is locked first so two concurrent inserts for the same screen are serialised and cannot both pass the check.
DROP TRIGGER IF EXISTS trg_show_no_overlap_ins$$
CREATE TRIGGER trg_show_no_overlap_ins BEFORE INSERT ON shows FOR EACH ROW
BEGIN
  DECLARE v_lock INT UNSIGNED;
  IF NEW.status = 'SCHEDULED' THEN
    SELECT screen_id INTO v_lock FROM screens WHERE screen_id = NEW.screen_id FOR UPDATE;
    IF EXISTS (SELECT 1 FROM shows WHERE screen_id = NEW.screen_id AND status = 'SCHEDULED'
                  AND show_datetime < NEW.show_datetime + INTERVAL NEW.duration_min MINUTE AND end_datetime > NEW.show_datetime) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Show overlaps another show on this screen';
    END IF;
  END IF;
END$$

DROP TRIGGER IF EXISTS trg_show_no_overlap_upd$$
CREATE TRIGGER trg_show_no_overlap_upd BEFORE UPDATE ON shows FOR EACH ROW
BEGIN
  DECLARE v_lock INT UNSIGNED;
  IF NEW.status = 'SCHEDULED' AND (NEW.screen_id <> OLD.screen_id OR NEW.show_datetime <> OLD.show_datetime
                                   OR NEW.duration_min <> OLD.duration_min OR OLD.status <> 'SCHEDULED') THEN
    SELECT screen_id INTO v_lock FROM screens WHERE screen_id = NEW.screen_id FOR UPDATE;
    IF EXISTS (SELECT 1 FROM shows WHERE screen_id = NEW.screen_id AND status = 'SCHEDULED' AND show_id <> OLD.show_id
                  AND show_datetime < NEW.show_datetime + INTERVAL NEW.duration_min MINUTE AND end_datetime > NEW.show_datetime) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Show overlaps another show on this screen';
    END IF;
  END IF;
END$$

-- ───────────── users: security-relevant events ─────────────
DROP TRIGGER IF EXISTS trg_user_created_audit$$
CREATE TRIGGER trg_user_created_audit AFTER INSERT ON users FOR EACH ROW
BEGIN
  INSERT INTO audit_log (entity, entity_id, old_status, new_status, changed_by) VALUES ('user', NEW.user_id, NULL, NEW.role, NEW.user_id);
END$$

DROP TRIGGER IF EXISTS trg_user_role_audit$$
CREATE TRIGGER trg_user_role_audit AFTER UPDATE ON users FOR EACH ROW
BEGIN
  IF OLD.role <> NEW.role THEN   -- privilege change: always leave a trace
    INSERT INTO audit_log (entity, entity_id, old_status, new_status, changed_by) VALUES ('user', NEW.user_id, OLD.role, NEW.role, NULL);
  END IF;
END$$

DELIMITER ;
SET sql_notes = @gms_old_notes;
