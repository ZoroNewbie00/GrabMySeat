# Database Schema Dictionary

Comprehensive schema catalog for the `grabmyseat` MySQL database.

## 1. Physical Master Data Tables

### `cities`
- `id` (INT UNSIGNED AUTO_INCREMENT PRIMARY KEY)
- `name` (VARCHAR(100) NOT NULL)
- `state` (VARCHAR(100) NOT NULL)
- `is_active` (TINYINT(1) DEFAULT 1)
- `created_at` (TIMESTAMP DEFAULT CURRENT_TIMESTAMP)

### `theatres`
- `id` (INT UNSIGNED AUTO_INCREMENT PRIMARY KEY)
- `city_id` (INT UNSIGNED NOT NULL, FK -> cities.id)
- `name` (VARCHAR(150) NOT NULL)
- `address` (TEXT NOT NULL)
- `is_active` (TINYINT(1) DEFAULT 1)

### `screens`
- `id` (INT UNSIGNED AUTO_INCREMENT PRIMARY KEY)
- `theatre_id` (INT UNSIGNED NOT NULL, FK -> theatres.id)
- `screen_number` (INT NOT NULL)
- `name` (VARCHAR(50))
- `total_seats` (INT NOT NULL DEFAULT 0) - Verified by `sp_check_integrity()`

### `seat_tiers`
- `id` (INT UNSIGNED AUTO_INCREMENT PRIMARY KEY)
- `name` (VARCHAR(50) NOT NULL) - e.g. Silver, Gold, Platinum
- `base_price_multiplier` (DECIMAL(4,2) NOT NULL DEFAULT 1.00)

### `seats`
- `id` (INT UNSIGNED AUTO_INCREMENT PRIMARY KEY)
- `screen_id` (INT UNSIGNED NOT NULL, FK -> screens.id)
- `tier_id` (INT UNSIGNED NOT NULL, FK -> seat_tiers.id)
- `row_identifier` (VARCHAR(5) NOT NULL)
- `seat_number` (INT NOT NULL)
- Unique: `(screen_id, row_identifier, seat_number)`

---

## 2. Show & Inventory Management

### `shows`
- `id` (INT UNSIGNED AUTO_INCREMENT PRIMARY KEY)
- `movie_id` (INT UNSIGNED NOT NULL, FK -> movies.id)
- `screen_id` (INT UNSIGNED NOT NULL, FK -> screens.id)
- `start_datetime` (DATETIME NOT NULL)
- `end_datetime` (DATETIME GENERATED ALWAYS AS ...)
- `base_price` (DECIMAL(8,2) NOT NULL)
- `status` (ENUM('SCHEDULED','CANCELLED','COMPLETED') DEFAULT 'SCHEDULED')
- Unique: `(screen_id, start_datetime)`

### `show_seats`
- `id` (INT UNSIGNED AUTO_INCREMENT PRIMARY KEY)
- `show_id` (INT UNSIGNED NOT NULL, FK -> shows.id)
- `seat_id` (INT UNSIGNED NOT NULL, FK -> seats.id)
- `price` (DECIMAL(8,2) NOT NULL) - Frozen snapshot calculated by `fn_calculate_price`
- `status` (ENUM('AVAILABLE','LOCKED','BOOKED') NOT NULL DEFAULT 'AVAILABLE')
- `locked_until` (DATETIME NULL)
- `locked_by_user_id` (INT UNSIGNED NULL)
- Unique: `(show_id, seat_id)`
- Indexes: `idx_ss_show_status (show_id, status)`, `idx_ss_sweep (status, locked_until)`

---

## 3. Transactional & Ledger Tables

### `bookings`
- `id` (INT UNSIGNED AUTO_INCREMENT PRIMARY KEY)
- `booking_reference` (VARCHAR(36) NOT NULL UNIQUE)
- `user_id` (INT UNSIGNED NOT NULL, FK -> users.id)
- `show_id` (INT UNSIGNED NOT NULL, FK -> shows.id)
- `status` (ENUM('PENDING','CONFIRMED','CANCELLED','EXPIRED') NOT NULL)
- `total_amount` (DECIMAL(10,2) NOT NULL)
- `pending_key` (VIRTUAL GENERATED: `IF(status='PENDING', 1, NULL)`)
- Unique: `uq_one_pending (user_id, show_id, pending_key)` - Limits to max 1 pending hold

### `booking_seats`
- `booking_id` (INT UNSIGNED NOT NULL, FK -> bookings.id)
- `show_seat_id` (INT UNSIGNED NOT NULL, FK -> show_seats.id)
- `price_paid` (DECIMAL(8,2) NOT NULL) - Snapshot for immutable accounting
- PRIMARY KEY `(booking_id, show_seat_id)`

### `payments` (Append-Only Ledger)
- `id` (INT UNSIGNED AUTO_INCREMENT PRIMARY KEY)
- `booking_id` (INT UNSIGNED NOT NULL, FK -> bookings.id)
- `amount` (DECIMAL(10,2) NOT NULL)
- `payment_method` (VARCHAR(50) NOT NULL)
- `status` (ENUM('SUCCESS','FAILED','REFUNDED') NOT NULL)
- `idempotency_key` (VARCHAR(64) NULL)
- Triggers: `trg_payments_no_update`, `trg_payments_no_delete`

### `audit_log` (Immutable Security Trail)
- `id` (BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY)
- `entity_name` (VARCHAR(50) NOT NULL)
- `entity_id` (INT UNSIGNED NOT NULL)
- `action` (VARCHAR(20) NOT NULL)
- `payload` (JSON NULL)
- `changed_by` (INT UNSIGNED NULL)
- `created_at` (TIMESTAMP DEFAULT CURRENT_TIMESTAMP)
- Triggers: `trg_audit_no_update`, `trg_audit_no_delete`
