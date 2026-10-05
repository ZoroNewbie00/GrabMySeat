-- GrabMySeat SQL catalog (sqlc input).
--
-- This file is BOTH the sqlc input and the runtime source of truth: Go embeds
-- it, parses the `-- name:` directives, and PREPARES every statement on both
-- pools at start-up. There is therefore exactly one copy of every SQL string in
-- the repository, and running `sqlc generate` cannot produce code that disagrees
-- with what the server executes.
--
-- Rules for anything in this file:
--   1. Only bound parameters (? / :name). No string concatenation, ever. The one
--      dynamic value in the project -- a variable-length seat id list -- arrives
--      as a JSON array consumed by JSON_TABLE, not as a comma-split string.
--   2. No statement invents a price, a role, a status or a user id. p_user_id is
--      always bound from the verified JWT by the Go layer.
--   3. Customer statements use only views and SQL SECURITY DEFINER procedures,
--      because customer_role has no base-table rights.
--   4. v_seat_status is the seat read path: it folds expired locks into
--      AVAILABLE, so the read side never shows a ghost lock.

-- ===========================================================================
-- Authentication (customer pool; customer_role cannot SELECT from users)
-- ===========================================================================

-- name: RegisterUser :one
CALL sp_register_user(?, ?, ?, ?);

-- name: UserForLogin :one
CALL sp_get_user_for_login(?);

-- name: StoreRefreshToken :exec
CALL sp_store_refresh_token(?, ?, ?);

-- name: RefreshTokenByHash :one
CALL sp_get_refresh_token(?);

-- name: RevokeRefreshToken :exec
CALL sp_revoke_refresh_token(?);

-- name: RevokeRefreshTokenFamily :exec
CALL sp_revoke_refresh_token_family(?);

-- ===========================================================================
-- Catalogue reads (public views only)
-- ===========================================================================

-- no-params: public reference data with no owner to scope by
-- name: ListCities :many
SELECT c.city_id AS CityID, c.name AS Name, c.state AS State
  FROM cities c
 WHERE c.is_active = 1
 ORDER BY c.name;

-- name: ListShows :many
-- One prepared statement serves both "shows in a city" and "shows everywhere":
-- a NULL city matches every row, so the optional filter never needs a second
-- query string. Columns are those of v_show_availability as defined in the
-- database phase.
SELECT v.show_id       AS ShowID,
       v.movie_id      AS MovieID,
       v.movie_title   AS MovieName,
       v.theatre_name  AS TheatreName,
       v.city_name     AS CityName,
       v.screen_name   AS ScreenName,
       v.starts_at     AS StartsAt,
       v.total_seats   AS TotalSeats,
       v.available     AS Available,
       v.locked        AS Locked,
       v.booked        AS Booked
  FROM v_show_availability v
 WHERE (? IS NULL OR v.city_name = ?)
   AND v.starts_at >= NOW()
 ORDER BY v.starts_at, v.show_id
 LIMIT 200;

-- name: ShowHeader :one
SELECT s.show_id                AS ShowID,
       s.show_datetime          AS StartsAt,
       s.end_datetime           AS EndsAt,
       s.base_price             AS BasePrice,
       s.movie_id               AS MovieID,
       m.title                  AS MovieName,
       m.certificate            AS Certificate,
       m.runtime                AS RuntimeMin,
       s.screen_id              AS ScreenID,
       sc.name                  AS ScreenName,
       t.theatre_id             AS TheatreID,
       t.name                   AS TheatreName,
       ci.name                  AS CityName
  FROM shows s
  JOIN movies  m  ON m.movie_id  = s.movie_id
  JOIN screens sc ON sc.screen_id = s.screen_id
  JOIN theatres t ON t.theatre_id = sc.theatre_id
  JOIN cities  ci ON ci.city_id  = t.city_id
 WHERE s.show_id = ?
   AND s.status = 'SCHEDULED';

-- name: ShowSeatMap :many
-- The seat map for one show. locked_by is selected only so the repository can
-- turn it into a boolean "mine"; it never leaves the repository package.
SELECT ss.show_seat_id AS ShowSeatID,
       ss.seat_id      AS SeatID,
       st.row_label    AS RowLabel,
       st.seat_number  AS SeatNumber,
       tr.name         AS TierName,
       ss.price        AS Price,
       ss.effective_status AS Status,
       ss.locked_by    AS LockedBy
  FROM v_seat_status ss
  JOIN seats      st ON st.seat_id  = ss.seat_id
  JOIN seat_tiers tr ON tr.tier_id  = st.tier_id
 WHERE ss.show_id = ?
 ORDER BY st.row_label, st.seat_number;

-- name: ShowSeatCounts :one
SELECT COALESCE(SUM(effective_status = 'AVAILABLE'), 0) AS Available,
       COALESCE(SUM(effective_status = 'LOCKED'), 0)    AS Locked,
       COALESCE(SUM(effective_status = 'BOOKED'), 0)    AS Booked
  FROM v_seat_status
 WHERE show_id = ?;

-- no-params: public menu, priced by the database and not owned by a user
-- name: ListFoodItems :many
SELECT f.item_id AS ItemID, f.name AS Name, f.category AS Category,
       f.price AS Price, f.is_veg AS Veg
  FROM food_items f
 WHERE f.is_active = 1 AND f.available = 1
 ORDER BY f.category, f.name;

-- ===========================================================================
-- Seat lock: the headline transaction
-- ===========================================================================

-- name: LockSeats :many
-- Seat ids travel as a JSON array, never as a comma-separated string the
-- procedure would have to split and rebuild into SQL. sp_lock_seats owns the
-- transaction, the row locks and the server-side price.
CALL sp_lock_seats(?, ?, ?);

-- name: LockedBookingTotal :one
-- The total the DATABASE wrote to bookings.total_amount, scoped by the caller's
-- user id. This is the value returned to the browser. It is not read from the
-- request, and it is not recomputed in Go.
SELECT total_amount AS TotalAmount
  FROM bookings
 WHERE booking_id = ?
   AND user_id = ?;

-- name: LockedSeatTierPrice :one
-- Independent, seat-tier-derived total for the seats just locked. Joining
-- seat_tiers is what makes the tier basis of the price explicit rather than
-- implied: the seat map prices are frozen from base_price x tier multiplier x
-- pricing-rule multiplier when the show's seats were generated.
SELECT COALESCE(SUM(ss.price), 0) AS TierPriceTotal,
       COUNT(*)                  AS SeatCount,
       GROUP_CONCAT(DISTINCT tr.name ORDER BY tr.name) AS Tiers
  FROM JSON_TABLE(?, '$[*]' COLUMNS (seat_id BIGINT PATH '$')) jt
  JOIN v_seat_status ss ON ss.show_id = ? AND ss.seat_id = jt.seat_id
  JOIN seats           st ON st.seat_id  = ss.seat_id
  JOIN seat_tiers      tr ON tr.tier_id  = st.tier_id
 WHERE ss.locked_by = ?;

-- name: LockedSeatRows :many
-- Confirmation that each requested seat is now held by this user, read inside the
-- same transaction as the CALL.
SELECT show_seat_id AS ShowSeatID, seat_id AS SeatID, effective_status AS Status
  FROM v_seat_status
 WHERE show_id = ?
   AND seat_id IN (
       SELECT jt.seat_id
         FROM JSON_TABLE(?, '$[*]' COLUMNS (seat_id BIGINT PATH '$')) jt
       )
 ORDER BY seat_id;

-- name: ReleaseLock :one
CALL sp_release_my_lock(?, ?);

-- ===========================================================================
-- Bookings (every statement is scoped by user_id from the verified token)
-- ===========================================================================

-- name: PendingBooking :one
SELECT b.booking_id   AS BookingID,
       b.show_id      AS ShowID,
       b.status       AS Status,
       b.total_amount AS TotalAmount,
       b.created_at   AS CreatedAt,
       s.show_datetime AS StartsAt,
       m.title        AS MovieName,
       th.name        AS TheatreName,
       (SELECT COUNT(*) FROM booking_seats bs WHERE bs.booking_id = b.booking_id) AS SeatCount,
       (SELECT MIN(locked_until)
          FROM show_seats ss
          JOIN booking_seats bs2 ON bs2.show_seat_id = ss.show_seat_id
         WHERE bs2.booking_id = b.booking_id) AS LockedUntil
  FROM bookings b
  JOIN shows   s  ON s.show_id  = b.show_id
  JOIN movies  m  ON m.movie_id  = s.movie_id
  JOIN screens sc ON sc.screen_id = s.screen_id
  JOIN theatres th ON th.theatre_id = sc.theatre_id
 WHERE b.user_id = ?
   AND b.status = 'PENDING'
 ORDER BY b.created_at DESC
 LIMIT 1;

-- name: BookingForUser :one
-- IDOR prevention: the user id comes from the verified token and is part of the
-- WHERE clause, so another user's booking is indistinguishable from one that
-- does not exist.
SELECT b.booking_id   AS BookingID,
       b.show_id      AS ShowID,
       b.status       AS Status,
       b.total_amount AS TotalAmount,
       b.ticket_code  AS TicketCode,
       b.checked_in   AS CheckedIn,
       s.show_datetime AS StartsAt,
       m.title        AS MovieName,
       m.certificate  AS Certificate,
       sc.name        AS ScreenName,
       th.name        AS TheatreName,
       (SELECT MIN(locked_until)
          FROM show_seats ss
          JOIN booking_seats bs2 ON bs2.show_seat_id = ss.show_seat_id
         WHERE bs2.booking_id = b.booking_id) AS LockedUntil
  FROM bookings b
  JOIN shows   s  ON s.show_id  = b.show_id
  JOIN movies  m  ON m.movie_id  = s.movie_id
  JOIN screens sc ON sc.screen_id = s.screen_id
  JOIN theatres th ON th.theatre_id = sc.theatre_id
 WHERE b.booking_id = ?
   AND b.user_id = ?;

-- name: BookingSeatLines :many
-- The join path is three hops, not one. booking_seats.show_seat_id is the show's
-- copy of a physical seat, so it points at show_seats.show_seat_id and not at
-- seats.seat_id. Joining straight to seats would silently attach the booking to a
-- seat with the same number in a different row -- or to nothing at all, since the
-- two id spaces are allocated independently.
SELECT st.row_label   AS RowLabel,
       st.seat_number AS SeatNumber,
       tr.name        AS TierName,
       bs.price_paid  AS PricePaid
  FROM booking_seats bs
  JOIN show_seats ss ON ss.show_seat_id = bs.show_seat_id
  JOIN seats      st ON st.seat_id      = ss.seat_id
  JOIN seat_tiers tr ON tr.tier_id      = st.tier_id
 WHERE bs.booking_id = ?
   AND EXISTS (SELECT 1 FROM bookings b
                WHERE b.booking_id = bs.booking_id AND b.user_id = ?)
 ORDER BY st.row_label, st.seat_number;

-- name: UserBookings :many
CALL sp_user_bookings(?);

-- name: ConfirmBooking :many
-- sp_confirm_booking applies the coupon under a SAVEPOINT, so a bad coupon leaves
-- the seats held and returns the booking as still PENDING.
CALL sp_confirm_booking(?, ?, ?, ?);

-- name: CancelBooking :many
CALL sp_cancel_booking(?, ?, ?);

-- name: RefundPreview :one
-- Ownership is re-checked here because fn_refund_amount is a plain function over
-- the booking id and would otherwise answer for any booking.
SELECT fn_refund_amount(?) AS RefundAmount
  FROM bookings b
 WHERE b.booking_id = ? AND b.user_id = ? AND b.status = 'CONFIRMED';

-- name: PaymentByBooking :one
SELECT p.status  AS Status,
       p.amount  AS Amount,
       p.txn_ref AS TxnRef
  FROM payments p
  JOIN bookings b ON b.booking_id = p.booking_id
 WHERE p.booking_id = ?
   AND b.user_id = ?
 ORDER BY p.payment_id DESC
 LIMIT 1;

-- ===========================================================================
-- Idempotency (double-click protection on lock, confirm and cancel)
-- ===========================================================================

-- name: ClaimIdempotencyKey :exec

-- The composite primary key makes a concurrent duplicate fail with 1062, which is
-- the signal to replay the stored response instead of acting twice.
INSERT INTO idempotency_keys (user_id, endpoint, idem_key, request_hash)
VALUES (?, ?, ?, ?);

-- name: StoredIdempotentResponse :one
-- request_hash is returned so the caller can refuse to replay a response for a
-- different request body. Without it a key reused with new parameters would be
-- answered with the first call's result, which is worse than an error.
SELECT response_status AS Status, response_body AS Body, request_hash AS RequestHash
  FROM idempotency_keys
 WHERE user_id = ? AND endpoint = ? AND idem_key = ?;

-- name: CompleteIdempotencyKey :exec
UPDATE idempotency_keys
   SET response_status = ?, response_body = ?
 WHERE user_id = ? AND endpoint = ? AND idem_key = ?;

-- name: ReleaseIdempotencyKey :exec
-- A failed action must not burn its key, so the caller can retry.
DELETE FROM idempotency_keys
 WHERE user_id = ? AND endpoint = ? AND idem_key = ?;

-- ===========================================================================
-- Admin pool only (gms_admin). No customer request can reach these.
--
-- Everything below the "scope: admin" marker is prepared on the admin pool only.
-- The marker is what does that, not this comment: customer_role has no EXECUTE on
-- these procedures, so preparing them as gms_customer would fail the boot.
-- ===========================================================================

-- scope: admin
-- name: GenerateShows :many
CALL sp_generate_shows(?, ?);

-- name: DailyRevenueReport :many
CALL sp_daily_revenue_report(?);

-- no-params: a health probe over the whole database, not a read of user data
-- name: CheckIntegrity :many
CALL sp_check_integrity();

-- name: AuditLogPage :many
SELECT a.log_id     AS LogID,
       a.entity     AS Entity,
       a.entity_id  AS EntityID,
       a.old_status AS OldStatus,
       a.new_status AS NewStatus,
       a.changed_by AS ChangedBy,
       a.changed_at AS ChangedAt
  FROM audit_log a
 ORDER BY a.log_id DESC
 LIMIT ?;

-- name: TheatreRevenue :many
SELECT * FROM v_theatre_revenue ORDER BY 1 LIMIT ?;

-- name: ScanTicket :execrows
-- The strict scan rule: confirmed, not already checked in, and inside the window
-- around the show. Zero rows affected means invalid, already used, cancelled or
-- outside the window, which is how double entry is prevented atomically.
UPDATE bookings b
  JOIN shows s ON s.show_id = b.show_id
   SET b.checked_in = 1
 WHERE b.ticket_code = ?
   AND b.status = 'CONFIRMED'
   AND b.checked_in = 0
   AND NOW() BETWEEN s.show_datetime - INTERVAL 2 HOUR AND s.end_datetime;