-- 0001_schema.sql | run as gms_migrator | MySQL 8.0 / InnoDB / utf8mb4
-- Times are DATETIME in IST wall-clock (server TZ = Asia/Kolkata); money is DECIMAL(10,2). Idempotent: CREATE TABLE IF NOT EXISTS.
-- Lock-window length is data (settings.lock_minutes), not a constant, so the demo can shorten it with one UPDATE.
USE grabmyseat;
-- Idempotent DROP/CREATE ... IF [NOT] EXISTS emit informational Notes (1305/1360) on a first apply; suppress NOTES only (never warnings/errors).
SET @gms_old_notes = @@sql_notes, sql_notes = 0;
SET NAMES utf8mb4;

-- ───────────── configuration ─────────────
CREATE TABLE IF NOT EXISTS settings (
  setting_key   VARCHAR(40)  NOT NULL,
  setting_value VARCHAR(100) NOT NULL,
  PRIMARY KEY (setting_key)
) ENGINE=InnoDB;
INSERT IGNORE INTO settings VALUES ('lock_minutes','10');

-- ───────────── identity & security ─────────────
CREATE TABLE IF NOT EXISTS users (
  user_id       INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(150) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,                 -- bcrypt, never plaintext
  phone         VARCHAR(20)  NULL,
  role          ENUM('ADMIN','CUSTOMER') NOT NULL DEFAULT 'CUSTOMER',
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS refresh_tokens (
  token_id   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    INT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,                        -- SHA-256 hex of the opaque token
  family_id  CHAR(32) NOT NULL,                        -- rotation family; reuse of a used token revokes the family
  expires_at DATETIME NOT NULL,
  revoked    TINYINT NOT NULL DEFAULT 0,
  used_at    DATETIME NULL,
  user_agent VARCHAR(200) NULL,
  ip_hash    CHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (token_id),
  UNIQUE KEY uq_refresh_hash (token_hash),
  KEY idx_refresh_user (user_id),
  KEY idx_refresh_family (family_id),
  CONSTRAINT fk_refresh_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS password_resets (
  reset_id   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    INT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at    DATETIME NULL,
  PRIMARY KEY (reset_id),
  UNIQUE KEY uq_reset_hash (token_hash),
  KEY idx_reset_user (user_id),
  CONSTRAINT fk_reset_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS login_attempts (
  attempt_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  email      VARCHAR(150) NOT NULL,                    -- no FK: failed attempts for unknown emails are still recorded
  ip_hash    CHAR(64) NULL,
  success    TINYINT NOT NULL,
  attempted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (attempt_id),
  KEY idx_attempts_email_time (email, attempted_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS security_events (
  event_id   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    INT UNSIGNED NULL,
  event_type VARCHAR(40) NOT NULL,
  detail     VARCHAR(255) NULL,
  ip_hash    CHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (event_id),
  KEY idx_secev_user (user_id),
  CONSTRAINT fk_secev_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS idempotency_keys (
  idem_key      CHAR(36) NOT NULL,
  user_id       INT UNSIGNED NOT NULL,
  endpoint      VARCHAR(60) NOT NULL,
  request_hash  CHAR(64) NOT NULL,
  response_status SMALLINT NULL,
  response_body JSON NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (idem_key, user_id),
  KEY idx_idem_created (created_at),
  CONSTRAINT fk_idem_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ───────────── catalogue ─────────────
CREATE TABLE IF NOT EXISTS cities (
  city_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name      VARCHAR(80) NOT NULL,
  state     VARCHAR(80) NOT NULL,
  is_active TINYINT NOT NULL DEFAULT 1,
  PRIMARY KEY (city_id),
  UNIQUE KEY uq_city_name (name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS theatres (
  theatre_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  city_id    INT UNSIGNED NOT NULL,
  name       VARCHAR(120) NOT NULL,
  address    VARCHAR(255) NULL,
  is_active  TINYINT NOT NULL DEFAULT 1,
  PRIMARY KEY (theatre_id),
  UNIQUE KEY uq_theatre_city_name (city_id, name),
  CONSTRAINT fk_theatre_city FOREIGN KEY (city_id) REFERENCES cities (city_id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS screens (
  screen_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  theatre_id  INT UNSIGNED NOT NULL,
  name        VARCHAR(40) NOT NULL,
  total_seats SMALLINT UNSIGNED NOT NULL,               -- must equal COUNT(seats); verified by sp_check_integrity
  PRIMARY KEY (screen_id),
  UNIQUE KEY uq_screen_theatre_name (theatre_id, name),
  CONSTRAINT fk_screen_theatre FOREIGN KEY (theatre_id) REFERENCES theatres (theatre_id) ON DELETE RESTRICT,
  CONSTRAINT ck_screen_seats CHECK (total_seats > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS seat_tiers (
  tier_id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name             VARCHAR(30) NOT NULL,
  price_multiplier DECIMAL(4,2) NOT NULL,
  PRIMARY KEY (tier_id),
  UNIQUE KEY uq_tier_name (name),
  CONSTRAINT ck_tier_mult CHECK (price_multiplier > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS seats (
  seat_id     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  screen_id   INT UNSIGNED NOT NULL,
  row_label   VARCHAR(3) NOT NULL,
  seat_number SMALLINT UNSIGNED NOT NULL,
  tier_id     INT UNSIGNED NOT NULL,
  PRIMARY KEY (seat_id),
  UNIQUE KEY uq_seat_position (screen_id, row_label, seat_number),
  KEY idx_seat_tier (tier_id),
  CONSTRAINT fk_seat_screen FOREIGN KEY (screen_id) REFERENCES screens (screen_id) ON DELETE RESTRICT,
  CONSTRAINT fk_seat_tier   FOREIGN KEY (tier_id)   REFERENCES seat_tiers (tier_id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS movies (
  movie_id      INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tmdb_id       INT UNSIGNED NULL,
  title         VARCHAR(200) NOT NULL,
  overview      TEXT NULL,
  runtime       SMALLINT UNSIGNED NOT NULL,             -- minutes
  release_date  DATE NULL,
  rating        DECIMAL(3,1) NULL,                      -- TMDB average, informational
  poster_path   VARCHAR(255) NULL,
  backdrop_path VARCHAR(255) NULL,
  certificate   VARCHAR(10) NULL,
  is_active     TINYINT NOT NULL DEFAULT 1,
  PRIMARY KEY (movie_id),
  UNIQUE KEY uq_movie_tmdb (tmdb_id),
  CONSTRAINT ck_movie_runtime CHECK (runtime > 0),
  CONSTRAINT ck_movie_rating  CHECK (rating IS NULL OR rating BETWEEN 0 AND 10)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS genres (
  genre_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name     VARCHAR(40) NOT NULL,
  PRIMARY KEY (genre_id),
  UNIQUE KEY uq_genre_name (name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS movie_genres (
  movie_id INT UNSIGNED NOT NULL,
  genre_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (movie_id, genre_id),
  KEY idx_mg_genre (genre_id),
  CONSTRAINT fk_mg_movie FOREIGN KEY (movie_id) REFERENCES movies (movie_id) ON DELETE CASCADE,
  CONSTRAINT fk_mg_genre FOREIGN KEY (genre_id) REFERENCES genres (genre_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS languages (
  language_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name        VARCHAR(40) NOT NULL,
  PRIMARY KEY (language_id),
  UNIQUE KEY uq_language_name (name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS movie_languages (
  movie_id    INT UNSIGNED NOT NULL,
  language_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (movie_id, language_id),
  KEY idx_ml_lang (language_id),
  CONSTRAINT fk_ml_movie FOREIGN KEY (movie_id)    REFERENCES movies (movie_id) ON DELETE CASCADE,
  CONSTRAINT fk_ml_lang  FOREIGN KEY (language_id) REFERENCES languages (language_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS cast_crew (
  person_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name      VARCHAR(120) NOT NULL,
  PRIMARY KEY (person_id),
  UNIQUE KEY uq_person_name (name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS movie_cast (
  movie_id      INT UNSIGNED NOT NULL,
  person_id     INT UNSIGNED NOT NULL,
  role          ENUM('ACTOR','DIRECTOR') NOT NULL,
  billing_order TINYINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (movie_id, person_id, role),
  KEY idx_mc_person (person_id),
  CONSTRAINT fk_mc_movie  FOREIGN KEY (movie_id)  REFERENCES movies (movie_id) ON DELETE CASCADE,
  CONSTRAINT fk_mc_person FOREIGN KEY (person_id) REFERENCES cast_crew (person_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ───────────── pricing & policy ─────────────
CREATE TABLE IF NOT EXISTS pricing_rules (
  rule_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  day_type   ENUM('WEEKDAY','WEEKEND','HOLIDAY') NOT NULL,   -- HOLIDAY wins whenever holidays holds the show's date (fn_calculate_price)
  time_band  ENUM('MORNING','AFTERNOON','EVENING','NIGHT') NOT NULL,
  multiplier DECIMAL(4,2) NOT NULL,
  PRIMARY KEY (rule_id),
  UNIQUE KEY uq_rule (day_type, time_band),
  CONSTRAINT ck_rule_mult CHECK (multiplier > 0)
) ENGINE=InnoDB;

-- The holiday calendar fn_calculate_price consults. Kept as data, not hardcoded:
-- a DBA can add a date without a code change, and the HOLIDAY pricing rows finally
-- have something to match against (seed.sql lands demo dates inside the show window).
CREATE TABLE IF NOT EXISTS holidays (
  holiday_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  holiday_date DATE NOT NULL,
  name       VARCHAR(80) NOT NULL,
  PRIMARY KEY (holiday_id),
  UNIQUE KEY uq_holiday_date (holiday_date)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS refund_policies (
  policy_id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  min_hours_before_show SMALLINT UNSIGNED NOT NULL,
  refund_percent        TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (policy_id),
  UNIQUE KEY uq_refund_hours (min_hours_before_show),
  CONSTRAINT ck_refund_pct CHECK (refund_percent BETWEEN 0 AND 100)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS coupons (
  coupon_id      INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code           VARCHAR(20) NOT NULL,
  discount_type  ENUM('FLAT','PERCENT') NOT NULL,
  discount_value DECIMAL(8,2) NOT NULL,
  min_amount     DECIMAL(8,2) NOT NULL DEFAULT 0,
  max_uses       INT UNSIGNED NOT NULL,
  used_count     INT UNSIGNED NOT NULL DEFAULT 0,
  valid_from     DATETIME NOT NULL,
  valid_to       DATETIME NOT NULL,
  is_active      TINYINT NOT NULL DEFAULT 1,
  PRIMARY KEY (coupon_id),
  UNIQUE KEY uq_coupon_code (code),
  CONSTRAINT ck_coupon_value CHECK (discount_value > 0 AND (discount_type = 'FLAT' OR discount_value <= 100)),
  CONSTRAINT ck_coupon_window CHECK (valid_to > valid_from),
  CONSTRAINT ck_coupon_uses CHECK (used_count <= max_uses)      -- the race-proof usage cap: the 101st redemption fails here
) ENGINE=InnoDB;

-- ───────────── shows & seat inventory ─────────────
CREATE TABLE IF NOT EXISTS shows (
  show_id       INT UNSIGNED NOT NULL AUTO_INCREMENT,
  movie_id      INT UNSIGNED NOT NULL,
  screen_id     INT UNSIGNED NOT NULL,
  show_datetime DATETIME NOT NULL,
  duration_min  SMALLINT UNSIGNED NOT NULL,             -- runtime + cleaning buffer, frozen at creation
  base_price    DECIMAL(8,2) NOT NULL,
  status        ENUM('SCHEDULED','CANCELLED') NOT NULL DEFAULT 'SCHEDULED',
  end_datetime  DATETIME GENERATED ALWAYS AS (show_datetime + INTERVAL duration_min MINUTE) STORED,
  PRIMARY KEY (show_id),
  UNIQUE KEY uq_show_slot (screen_id, show_datetime),
  KEY idx_show_movie_time (movie_id, show_datetime),
  KEY idx_show_time (show_datetime),
  CONSTRAINT fk_show_movie  FOREIGN KEY (movie_id)  REFERENCES movies (movie_id)  ON DELETE RESTRICT,
  CONSTRAINT fk_show_screen FOREIGN KEY (screen_id) REFERENCES screens (screen_id) ON DELETE RESTRICT,
  CONSTRAINT ck_show_price CHECK (base_price > 0),
  CONSTRAINT ck_show_duration CHECK (duration_min > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS show_seats (
  show_seat_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  show_id      INT UNSIGNED NOT NULL,
  seat_id      INT UNSIGNED NOT NULL,
  status       ENUM('AVAILABLE','LOCKED','BOOKED') NOT NULL DEFAULT 'AVAILABLE',
  price        DECIMAL(8,2) NOT NULL,                   -- snapshot at creation, never recomputed
  locked_by    INT UNSIGNED NULL,
  locked_until DATETIME NULL,
  PRIMARY KEY (show_seat_id),
  UNIQUE KEY uq_show_seat (show_id, seat_id),           -- one inventory row per (show, seat): the double-booking backstop
  KEY idx_ss_show_status (show_id, status),
  KEY idx_ss_sweep (status, locked_until),              -- the expiry sweep's range scan
  KEY idx_ss_locked_by (locked_by),
  CONSTRAINT fk_ss_show FOREIGN KEY (show_id)   REFERENCES shows (show_id) ON DELETE CASCADE,
  CONSTRAINT fk_ss_seat FOREIGN KEY (seat_id)   REFERENCES seats (seat_id) ON DELETE RESTRICT,
  CONSTRAINT fk_ss_user FOREIGN KEY (locked_by) REFERENCES users (user_id) ON DELETE SET NULL,
  CONSTRAINT ck_ss_price CHECK (price > 0)
) ENGINE=InnoDB;

-- ───────────── bookings, payments, ledger ─────────────
CREATE TABLE IF NOT EXISTS bookings (
  booking_id      BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id         INT UNSIGNED NOT NULL,
  show_id         INT UNSIGNED NOT NULL,
  status          ENUM('PENDING','CONFIRMED','CANCELLED','EXPIRED') NOT NULL DEFAULT 'PENDING',
  total_amount    DECIMAL(10,2) NOT NULL,               -- gross: seats + food, BEFORE coupon
  discount_amount DECIMAL(10,2) NOT NULL DEFAULT 0,     -- coupon snapshot; amount paid = total_amount - discount_amount
  coupon_id       INT UNSIGNED NULL,
  ticket_code     CHAR(32) NOT NULL,
  checked_in      TINYINT NOT NULL DEFAULT 0,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  pending_key     TINYINT GENERATED ALWAYS AS (IF(status = 'PENDING', 1, NULL)) VIRTUAL,
  PRIMARY KEY (booking_id),
  UNIQUE KEY uq_booking_ticket (ticket_code),
  UNIQUE KEY uq_one_pending (user_id, show_id, pending_key),  -- NULLs never collide: at most ONE pending booking per user per show
  KEY idx_booking_user_time (user_id, created_at),
  KEY idx_booking_show (show_id),
  KEY idx_booking_status (status),
  CONSTRAINT fk_booking_user   FOREIGN KEY (user_id)   REFERENCES users (user_id)     ON DELETE RESTRICT,
  CONSTRAINT fk_booking_show   FOREIGN KEY (show_id)   REFERENCES shows (show_id)     ON DELETE RESTRICT,
  CONSTRAINT fk_booking_coupon FOREIGN KEY (coupon_id) REFERENCES coupons (coupon_id) ON DELETE RESTRICT,
  CONSTRAINT ck_booking_total CHECK (total_amount >= 0),
  CONSTRAINT ck_booking_discount CHECK (discount_amount >= 0 AND discount_amount <= total_amount)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS booking_seats (
  booking_id   BIGINT UNSIGNED NOT NULL,
  show_seat_id BIGINT UNSIGNED NOT NULL,
  price_paid   DECIMAL(8,2) NOT NULL,
  PRIMARY KEY (booking_id, show_seat_id),
  KEY idx_bs_show_seat (show_seat_id),
  CONSTRAINT fk_bs_booking   FOREIGN KEY (booking_id)   REFERENCES bookings (booking_id)     ON DELETE CASCADE,
  CONSTRAINT fk_bs_show_seat FOREIGN KEY (show_seat_id) REFERENCES show_seats (show_seat_id) ON DELETE RESTRICT,
  CONSTRAINT ck_bs_price CHECK (price_paid > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS food_items (
  item_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name      VARCHAR(80) NOT NULL,
  category  ENUM('COMBO','SNACK','BEVERAGE') NOT NULL,
  price     DECIMAL(8,2) NOT NULL,
  is_veg    TINYINT NOT NULL DEFAULT 1,
  available TINYINT NOT NULL DEFAULT 1,
  is_active TINYINT NOT NULL DEFAULT 1,
  PRIMARY KEY (item_id),
  UNIQUE KEY uq_food_name (name),
  CONSTRAINT ck_food_price CHECK (price > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS booking_food (
  booking_id BIGINT UNSIGNED NOT NULL,
  item_id    INT UNSIGNED NOT NULL,
  quantity   TINYINT UNSIGNED NOT NULL,
  unit_price DECIMAL(8,2) NOT NULL,                     -- snapshot: later menu price changes never alter old bookings
  PRIMARY KEY (booking_id, item_id),
  KEY idx_bf_item (item_id),
  CONSTRAINT fk_bf_booking FOREIGN KEY (booking_id) REFERENCES bookings (booking_id) ON DELETE CASCADE,
  CONSTRAINT fk_bf_item    FOREIGN KEY (item_id)    REFERENCES food_items (item_id)  ON DELETE RESTRICT,
  CONSTRAINT ck_bf_qty CHECK (quantity BETWEEN 1 AND 10),
  CONSTRAINT ck_bf_price CHECK (unit_price > 0)
) ENGINE=InnoDB;

-- Append-only ledger (trg_payments_no_update/no_delete): a refund is a NEW row with status REFUNDED, never an UPDATE.
CREATE TABLE IF NOT EXISTS payments (
  payment_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  booking_id BIGINT UNSIGNED NOT NULL,
  amount     DECIMAL(10,2) NOT NULL,
  method     ENUM('MOCK_UPI','MOCK_CARD','MOCK_WALLET') NOT NULL,
  status     ENUM('INITIATED','SUCCESS','FAILED','REFUNDED') NOT NULL,
  txn_ref    CHAR(24) NOT NULL,
  paid_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (payment_id),
  UNIQUE KEY uq_payment_txn (txn_ref),
  KEY idx_payment_booking (booking_id),
  CONSTRAINT fk_payment_booking FOREIGN KEY (booking_id) REFERENCES bookings (booking_id) ON DELETE RESTRICT,
  CONSTRAINT ck_payment_amount CHECK (amount >= 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS coupon_redemptions (
  coupon_id   INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NOT NULL,
  booking_id  BIGINT UNSIGNED NOT NULL,
  redeemed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (coupon_id, user_id),                     -- one redemption per user per coupon
  UNIQUE KEY uq_redemption_booking (booking_id),
  KEY idx_redemption_user (user_id),
  CONSTRAINT fk_cr_coupon  FOREIGN KEY (coupon_id)  REFERENCES coupons (coupon_id)   ON DELETE RESTRICT,
  CONSTRAINT fk_cr_user    FOREIGN KEY (user_id)    REFERENCES users (user_id)       ON DELETE RESTRICT,
  CONSTRAINT fk_cr_booking FOREIGN KEY (booking_id) REFERENCES bookings (booking_id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS cancellations (
  cancellation_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  booking_id      BIGINT UNSIGNED NOT NULL,
  cancelled_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  refund_amount   DECIMAL(10,2) NOT NULL,
  refund_percent  TINYINT UNSIGNED NOT NULL,
  reason          VARCHAR(200) NULL,
  PRIMARY KEY (cancellation_id),
  UNIQUE KEY uq_cancel_booking (booking_id),
  CONSTRAINT fk_cancel_booking FOREIGN KEY (booking_id) REFERENCES bookings (booking_id) ON DELETE RESTRICT,
  CONSTRAINT ck_cancel_refund CHECK (refund_amount >= 0 AND refund_percent <= 100)
) ENGINE=InnoDB;

-- ───────────── engagement ─────────────
CREATE TABLE IF NOT EXISTS waitlist (
  waitlist_id  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  show_id      INT UNSIGNED NOT NULL,
  user_id      INT UNSIGNED NOT NULL,
  tier_id      INT UNSIGNED NOT NULL,
  seats_wanted TINYINT UNSIGNED NOT NULL,
  status       ENUM('WAITING','NOTIFIED') NOT NULL DEFAULT 'WAITING',
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  notified_at  DATETIME NULL,
  PRIMARY KEY (waitlist_id),
  UNIQUE KEY uq_waitlist_user_show (show_id, user_id),
  KEY idx_waitlist_status (show_id, status, created_at),
  KEY idx_waitlist_user (user_id),
  CONSTRAINT fk_wl_show FOREIGN KEY (show_id) REFERENCES shows (show_id) ON DELETE CASCADE,
  CONSTRAINT fk_wl_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE,
  CONSTRAINT fk_wl_tier FOREIGN KEY (tier_id) REFERENCES seat_tiers (tier_id) ON DELETE RESTRICT,
  CONSTRAINT ck_wl_seats CHECK (seats_wanted BETWEEN 1 AND 10)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
  notification_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id         INT UNSIGNED NOT NULL,
  type            VARCHAR(30) NOT NULL,
  message         VARCHAR(255) NOT NULL,
  is_read         TINYINT NOT NULL DEFAULT 0,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (notification_id),
  KEY idx_notif_user (user_id, is_read, created_at),
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reviews (
  review_id  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    INT UNSIGNED NOT NULL,
  movie_id   INT UNSIGNED NOT NULL,
  rating     TINYINT UNSIGNED NOT NULL,
  comment    VARCHAR(1000) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (review_id),
  UNIQUE KEY uq_review_user_movie (user_id, movie_id),
  KEY idx_review_movie (movie_id),
  CONSTRAINT fk_review_user  FOREIGN KEY (user_id)  REFERENCES users (user_id)   ON DELETE CASCADE,
  CONSTRAINT fk_review_movie FOREIGN KEY (movie_id) REFERENCES movies (movie_id) ON DELETE CASCADE,
  CONSTRAINT ck_review_rating CHECK (rating BETWEEN 1 AND 10)
) ENGINE=InnoDB;

-- Append-only history (trg_audit_no_update/no_delete). No FK on changed_by/entity_id so history outlives the rows it describes.
CREATE TABLE IF NOT EXISTS audit_log (
  log_id     BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  entity     VARCHAR(30) NOT NULL,
  entity_id  BIGINT UNSIGNED NOT NULL,
  old_status VARCHAR(20) NULL,
  new_status VARCHAR(20) NOT NULL,
  changed_by INT UNSIGNED NULL,
  changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (log_id),
  KEY idx_audit_entity (entity, entity_id)
) ENGINE=InnoDB;
SET sql_notes = @gms_old_notes;
