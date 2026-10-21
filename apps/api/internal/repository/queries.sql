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
-- family_id travels from Go: login mints one, a refresh passes the family of the
-- token it consumed (sp_store_refresh_token validates nothing else).
CALL sp_store_refresh_token(?, ?, ?, ?);

-- name: RefreshTokenByHash :one
CALL sp_get_refresh_token(?);

-- name: RevokeRefreshToken :exec
CALL sp_revoke_refresh_token(?);

-- name: RevokeRefreshTokenFamily :exec
CALL sp_revoke_refresh_token_family(?);

-- name: RecordLoginAttempt :exec
-- Brute-force evidence in login_attempts (pruned after 7 days by the sweep).
-- Written best-effort from the login handler: a failed INSERT must never fail
-- a login. ip_hash is sha256(client IP), computed in Go; the raw IP never
-- reaches SQL.
CALL sp_record_login_attempt(?, ?, ?);

-- name: RecordSecurityEvent :exec
-- One row per notable security decision — today the refresh-token replay that
-- revoked a family (handlers/auth.go).
CALL sp_record_security_event(?, ?, ?, ?);

-- ===========================================================================
-- Catalogue reads (public views only)
-- ===========================================================================

-- name: ListMovies :many
-- v_movies_public already narrows to is_active = 1 and assembles genres and
-- languages; release_date is formatted in SQL because parseTime = true makes
-- the driver hand DATE back as time.Time.
--
-- Every optional filter is bound twice: once to test for NULL and once to
-- apply it. That is the same trick ListShows uses to serve "a city" and "no
-- city" from one prepared statement, so no SQL is ever assembled at run time
-- and no value is ever concatenated. An omitted filter arrives as NULL, and
-- NULL matches every row: `TRUE OR NULL` is TRUE.
SELECT m.movie_id        AS MovieID,
       m.tmdb_id         AS TMDBID,
       m.title           AS Title,
       m.overview        AS Overview,
       m.runtime         AS Runtime,
       DATE_FORMAT(m.release_date, '%Y-%m-%d') AS ReleaseDate,
       m.rating          AS Rating,
       m.poster_path     AS PosterPath,
       m.backdrop_path   AS BackdropPath,
       m.certificate     AS Certificate,
       m.genres          AS Genres,
       m.languages       AS Languages
  FROM v_movies_public m
 WHERE ( ? IS NULL OR EXISTS (SELECT 1 FROM v_show_header s
                               WHERE s.movie_id = m.movie_id
                                 AND s.city_name      = ?
                                 AND s.status         = 'SCHEDULED'
                                 AND s.show_datetime >= NOW()) )
   AND ( ? IS NULL OR m.title LIKE ? )
   AND ( ? IS NULL OR FIND_IN_SET(?, m.genres)    > 0 )
   AND ( ? IS NULL OR FIND_IN_SET(?, m.languages) > 0 )
   AND ( ? IS NULL OR m.rating >= ? )
   AND ( ? IS NULL OR m.rating <= ? )
 ORDER BY m.title
 LIMIT 200;

-- name: MovieDetail :one
-- sql.ErrNoRows here becomes 404 in dberr: an unknown or inactive movie id is
-- indistinguishable by design, so no inactive title leaks through an id probe.
SELECT m.movie_id        AS MovieID,
       m.tmdb_id         AS TMDBID,
       m.title           AS Title,
       m.overview        AS Overview,
       m.runtime         AS Runtime,
       DATE_FORMAT(m.release_date, '%Y-%m-%d') AS ReleaseDate,
       m.rating          AS Rating,
       m.poster_path     AS PosterPath,
       m.backdrop_path   AS BackdropPath,
       m.certificate     AS Certificate,
       m.genres          AS Genres,
       m.languages       AS Languages
  FROM v_movies_public m
 WHERE m.movie_id = ?;

-- name: MovieCast :many
-- Billing order is the display order; the view exposes a display name only.
SELECT c.person_name AS Name,
       c.role        AS Role,
       c.billing_order AS BillingOrder
  FROM v_movie_cast c
 WHERE c.movie_id = ?
 ORDER BY c.billing_order, c.person_name;

-- name: MovieRating :one
-- The customer-facing average comes from v_movie_ratings (Q21), not from the
-- TMDB rating column: one is what viewers of this cinema said, the other is a
-- figure imported with the title.
SELECT r.avg_rating   AS AvgRating,
       r.review_count AS ReviewCount
  FROM v_movie_ratings r
 WHERE r.movie_id = ?;

-- name: MovieShows :many
-- Shows for one movie, reusing v_show_availability so the same count/seat logic
-- applies as on the main show list. city and date are optional and bound twice
-- for the same NULL reason as ListMovies. `language` from the plan is not
-- offered: shows carries no language column, so filtering one movie's own
-- screenings by language would be a guess rather than a query.
SELECT v.show_id AS ShowID, v.movie_id AS MovieID, v.movie_title AS MovieName,
       v.theatre_name AS TheatreName, v.city_name AS CityName, v.screen_name AS ScreenName,
       v.starts_at AS StartsAt, v.total_seats AS TotalSeats, v.available AS Available,
       v.locked AS Locked, v.booked AS Booked
  FROM v_show_availability v
 WHERE v.movie_id = ?
   AND v.starts_at >= NOW()
   AND ( ? IS NULL OR v.city_name = ? )
   AND ( ? IS NULL OR DATE(v.starts_at) = ? )
 ORDER BY v.starts_at, v.show_id
 LIMIT 200;

-- name: ListReviews :many
SELECT r.review_id AS ReviewID, r.movie_id AS MovieID, r.reviewer AS Reviewer,
       r.rating AS Rating, r.comment AS Comment, r.created_at AS CreatedAt
  FROM v_reviews_public r
 WHERE r.movie_id = ?
 ORDER BY r.created_at DESC
 LIMIT 50;

-- name: AddReview :one
-- The write path is a DEFINER procedure: it enforces that the caller has a
-- CONFIRMED booking for the movie (trg_review_requires_booking), so a customer
-- cannot review a film they have not paid for.
CALL sp_add_review(?, ?, ?, ?);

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
       s.movie_title            AS MovieName,
       s.certificate            AS Certificate,
       s.runtime                AS RuntimeMin,
       s.screen_id              AS ScreenID,
       s.screen_name            AS ScreenName,
       s.theatre_id             AS TheatreID,
       s.theatre_name           AS TheatreName,
       s.city_name              AS CityName
  FROM v_show_header s
 WHERE s.show_id = ?
   AND s.status = 'SCHEDULED';

-- name: ShowSeatMap :many
-- The seat map for one show. locked_by is selected only so the repository can
-- turn it into a boolean "mine"; it never leaves the repository package.
SELECT ss.show_seat_id AS ShowSeatID,
       ss.seat_id      AS SeatID,
       ss.row_label    AS RowLabel,
       ss.seat_number  AS SeatNumber,
       ss.tier_name    AS TierName,
       ss.price        AS Price,
       ss.effective_status AS Status,
       ss.locked_by    AS LockedBy
  FROM v_seat_map ss
 WHERE ss.show_id = ?
 ORDER BY ss.row_label, ss.seat_number;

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
  FROM v_food_public f
 ORDER BY f.category, f.name;

-- no-params: public catalogue, no owner to scope by
-- name: ListCities :many
SELECT c.city_id AS CityID, c.name AS Name, c.state AS State
  FROM v_cities_public c
 ORDER BY c.name;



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
-- Ownership is enforced inside sp_booking_total (booking_id, user_id); the customer pool has no SELECT on bookings.
-- Ownership is enforced inside sp_booking_total (booking_id, user_id); the customer pool has no SELECT on bookings.
CALL sp_booking_total(?, ?);

-- name: LockedSeatTierPrice :one
-- Independent, seat-tier-derived total for the seats just locked. Joining
-- seat_tiers is what makes the tier basis of the price explicit rather than
-- implied: the seat map prices are frozen from base_price x tier multiplier x
-- pricing-rule multiplier when the show's seats were generated.
SELECT COALESCE(SUM(ss.price), 0) AS TierPriceTotal,
       COUNT(*)                  AS SeatCount,
       GROUP_CONCAT(DISTINCT ss.tier_name ORDER BY ss.tier_name) AS Tiers
  FROM JSON_TABLE(?, '$[*]' COLUMNS (seat_id BIGINT PATH '$')) jt
  JOIN v_seat_map ss ON ss.show_id = ? AND ss.seat_id = jt.seat_id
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
-- Returns the 9 columns repository/customer.go scans (the old SELECT returned 10 and could not Scan).
-- Returns the 9 columns repository/customer.go scans (the old SELECT returned 10 and could not Scan).
CALL sp_pending_booking(?);

-- name: BookingForUser :one
-- IDOR prevention: the user id comes from the verified token and is part of the
-- WHERE clause, so another user's booking is indistinguishable from one that
-- does not exist.
-- (booking_id, user_id). Wrong owner and unknown id both return an empty set -> sql.ErrNoRows -> the same 404.
-- (booking_id, user_id). Wrong owner and unknown id both return an empty set -> sql.ErrNoRows -> the same 404.
CALL sp_booking_detail(?, ?);

-- name: BookingSeatLines :many
-- The join path is three hops, not one. booking_seats.show_seat_id is the show's
-- copy of a physical seat, so it points at show_seats.show_seat_id and not at
-- seats.seat_id. Joining straight to seats would silently attach the booking to a
-- seat with the same number in a different row -- or to nothing at all, since the
-- two id spaces are allocated independently.
CALL sp_booking_seat_lines(?, ?);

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
-- (user_id, booking_id). Was fn_refund_amount(?) FROM bookings with 3 args; the customer pool cannot read bookings.
CALL sp_refund_preview(?, ?);

-- name: PaymentByBooking :one
CALL sp_booking_payment(?, ?);

-- ===========================================================================
-- Waitlist, notifications and food (every statement is scoped by p_user_id)
-- ===========================================================================

-- name: AddFoodToBooking :one
-- The price is read from food_items inside the procedure and snapshotted into
-- booking_food.unit_price, so the body carries an item id and a quantity and
-- never a price. The ownership check is bookings (booking_id, user_id) inside
-- the same statement.
CALL sp_add_food_to_booking(?, ?, ?, ?);

-- name: JoinWaitlist :one
-- sp_join_waitlist refuses a show that is not on sale, and refuses a tier that
-- still has free seats: the waitlist exists only for a genuinely sold-out row.
-- A second join for the same show is the duplicate (show_id, user_id), which is
-- 1062.
CALL sp_join_waitlist(?, ?, ?, ?);

-- name: LeaveWaitlist :one
-- Scoped by user_id inside the procedure, so an id that never existed and an id
-- that belongs to somebody else both report removed = 0 and the handler turns
-- both into the same 404.
CALL sp_leave_waitlist(?, ?);

-- name: MyWaitlist :many
-- The queue position is computed inside the procedure; a caller never sees
-- anybody else's place in line.
CALL sp_user_waitlist(?);

-- name: MyNotifications :many
CALL sp_user_notifications(?);

-- name: MarkNotificationRead :execrows
-- The UPDATE is scoped by user_id, so a foreign notification id affects zero
-- rows and the handler answers 404 rather than a 200 that lies.
CALL sp_mark_notification_read(?, ?);

-- ===========================================================================
-- Idempotency (double-click protection on lock, confirm and cancel)
-- ===========================================================================

-- name: ClaimIdempotencyKey :exec

-- The composite primary key makes a concurrent duplicate fail with 1062, which is
-- the signal to replay the stored response instead of acting twice.
CALL sp_idem_claim(?, ?, ?, ?);

-- name: StoredIdempotentResponse :one
-- request_hash is returned so the caller can refuse to replay a response for a
-- different request body. Without it a key reused with new parameters would be
-- answered with the first call's result, which is worse than an error.
CALL sp_idem_get(?, ?, ?);

-- name: CompleteIdempotencyKey :exec
CALL sp_idem_complete(?, ?, ?, ?, ?);

-- name: ReleaseIdempotencyKey :exec
-- A failed action must not burn its key, so the caller can retry.
CALL sp_idem_release(?, ?, ?);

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
  FROM v_audit_log a
 ORDER BY a.log_id DESC
 LIMIT ?;

-- name: TheatreRevenue :many
SELECT * FROM v_theatre_revenue ORDER BY 1 LIMIT ?;

-- name: ScanTicket :execrows
-- The strict scan rule: confirmed, not already checked in, and inside the window
-- around the show. Zero rows affected means invalid, already used, cancelled or
-- outside the window, which is how double entry is prevented atomically.
-- Strict rule (confirmed, not checked in, within [show-2h, end]) lives in sp_scan_ticket; rows affected = 1 means admitted.
CALL sp_scan_ticket(?);

-- name: ForceScanTicket :execrows
-- Demo / manager override: admits a confirmed ticket regardless of gate time window.
UPDATE bookings SET checked_in = 1 WHERE ticket_code = ? AND status = 'CONFIRMED' AND checked_in = 0;

-- name: DiagnoseTicket :one
-- Explains why a scan failed (too early, too late, already used, cancelled, or not found).
SELECT b.status, b.checked_in, s.show_datetime, s.end_datetime,
       IF(NOW() < s.show_datetime - INTERVAL 2 HOUR, 1, 0) AS too_early,
       IF(NOW() > s.end_datetime, 1, 0) AS too_late
  FROM bookings b
  JOIN shows s ON s.show_id = b.show_id
 WHERE b.ticket_code = ?;

-- ===========================================================================
-- Admin analytics (plan section 8, query catalog)
--
-- These read every user's rows, which is the point of a report, so they are
-- bound to the admin scope: the authorisation is RequireRole(ADMIN) plus the
-- closed pool switch, not a WHERE clause on one owner.
-- ===========================================================================

-- Q11: top 5 movies per city by revenue. RANK, not ROW_NUMBER, so a tie for
-- fifth is shown as a tie rather than being cut arbitrarily.
-- name: TopMoviesByCity :many
WITH city_revenue AS (
    SELECT c.city_id, c.name AS city_name, m.movie_id, m.title AS movie_title,
           SUM(bs.price_paid) AS revenue
      FROM bookings b
      JOIN booking_seats bs ON bs.booking_id = b.booking_id
      JOIN show_seats ss    ON ss.show_seat_id = bs.show_seat_id
      JOIN shows sh         ON sh.show_id = ss.show_id
      JOIN screens sc       ON sc.screen_id = sh.screen_id
      JOIN theatres t       ON t.theatre_id = sc.theatre_id
      JOIN cities c         ON c.city_id = t.city_id
      JOIN movies m         ON m.movie_id = sh.movie_id
     WHERE b.status = 'CONFIRMED'
     GROUP BY c.city_id, c.name, m.movie_id, m.title
), ranked AS (
    SELECT cr.*, RANK() OVER (PARTITION BY cr.city_id ORDER BY cr.revenue DESC) AS rank_in_city
      FROM city_revenue cr
)
SELECT city_name AS CityName, movie_title AS MovieTitle, revenue AS Revenue,
       rank_in_city AS RankInCity
  FROM ranked
 WHERE rank_in_city <= 5
 ORDER BY city_name, rank_in_city, revenue DESC
 LIMIT ?;

-- Q13: occupancy per show. A seat counts as taken when it is LOCKED or BOOKED;
-- AVAILABLE and CANCELLED do not, which is why a released hold lowers the number.
-- name: OccupancyByShow :many
SELECT sh.show_id AS ShowID,
       m.title AS MovieTitle,
       t.name AS TheatreName,
       DATE_FORMAT(sh.show_datetime, '%Y-%m-%d %H:%i') AS StartsAt,
       COUNT(ss.show_seat_id) AS TotalSeats,
       SUM(CASE WHEN ss.status IN ('LOCKED', 'BOOKED') THEN 1 ELSE 0 END) AS OccupiedSeats,
       ROUND(100 * SUM(CASE WHEN ss.status IN ('LOCKED', 'BOOKED') THEN 1 ELSE 0 END)
                 / NULLIF(COUNT(ss.show_seat_id), 0), 1) AS OccupancyPct
  FROM shows sh
  JOIN screens sc   ON sc.screen_id = sh.screen_id
  JOIN theatres t   ON t.theatre_id = sc.theatre_id
  JOIN movies m     ON m.movie_id = sh.movie_id
  JOIN show_seats ss ON ss.show_id = sh.show_id
 GROUP BY sh.show_id, m.title, t.name, sh.show_datetime
 ORDER BY sh.show_datetime DESC
 LIMIT ?;

-- Q6: theatres whose average occupancy beats the average for their own city.
-- The city figure is a correlated subquery in HAVING, which is the point of the
-- experiment: the comparison happens after grouping, not before.
-- name: AboveAverageTheatres :many
SELECT t.theatre_id AS TheatreID,
       t.name AS TheatreName,
       c.name AS CityName,
       ROUND(AVG(x.occupancy_pct), 1) AS OccupancyPct
  FROM (
        SELECT sh.show_id, sc.theatre_id,
               100 * SUM(CASE WHEN ss.status IN ('LOCKED', 'BOOKED') THEN 1 ELSE 0 END)
                 / NULLIF(COUNT(*), 0) AS occupancy_pct
          FROM shows sh
          JOIN screens sc    ON sc.screen_id = sh.screen_id
          JOIN show_seats ss ON ss.show_id = sh.show_id
         GROUP BY sh.show_id, sc.theatre_id
       ) x
  JOIN theatres t ON t.theatre_id = x.theatre_id
  JOIN cities c   ON c.city_id = t.city_id
 GROUP BY t.theatre_id, t.name, c.city_id, c.name
HAVING AVG(x.occupancy_pct) > (
        SELECT AVG(y.occupancy_pct)
          FROM (
                SELECT sh2.show_id, t2.city_id,
                       100 * SUM(CASE WHEN ss2.status IN ('LOCKED', 'BOOKED') THEN 1 ELSE 0 END)
                         / NULLIF(COUNT(*), 0) AS occupancy_pct
                  FROM shows sh2
                  JOIN screens sc2    ON sc2.screen_id = sh2.screen_id
                  JOIN theatres t2    ON t2.theatre_id = sc2.theatre_id
                  JOIN show_seats ss2 ON ss2.show_id = sh2.show_id
                 GROUP BY sh2.show_id, t2.city_id
               ) y
         WHERE y.city_id = c.city_id
      )
 ORDER BY OccupancyPct DESC
 LIMIT ?;

-- Q14: coupon usage. The LEFT JOIN keeps a coupon that has never been redeemed
-- in the report instead of hiding it, which is what an operator needs to see.
-- name: CouponUsage :many
SELECT c.coupon_id AS CouponID,
       c.code AS Code,
       c.discount_type AS DiscountType,
       c.discount_value AS DiscountValue,
       c.used_count AS UsedCount,
       c.max_uses AS MaxUses,
       c.is_active AS IsActive,
       COUNT(cr.booking_id) AS Redemptions,
       COALESCE(SUM(b.discount_amount), 0) AS DiscountGiven
  FROM coupons c
  LEFT JOIN coupon_redemptions cr ON cr.coupon_id = c.coupon_id
  LEFT JOIN bookings b            ON b.booking_id = cr.booking_id
 GROUP BY c.coupon_id, c.code, c.discount_type, c.discount_value,
          c.used_count, c.max_uses, c.is_active
 ORDER BY Redemptions DESC, c.code
 LIMIT ?;

-- Q19: food popularity. revenue is quantity times the snapshotted unit price,
-- not the live menu price, so a later price change never rewrites history.
-- name: FoodPopularity :many
SELECT f.item_id AS ItemID,
       f.name AS Name,
       f.category AS Category,
       SUM(bf.quantity) AS Quantity,
       COUNT(DISTINCT bf.booking_id) AS Orders,
       SUM(bf.quantity * bf.unit_price) AS Revenue
  FROM booking_food bf
  JOIN food_items f ON f.item_id = bf.item_id
 GROUP BY f.item_id, f.name, f.category
 ORDER BY Quantity DESC, f.name
 LIMIT ?;

-- Q17: cancellation and refund summary by month.
-- name: RefundSummary :many
SELECT DATE_FORMAT(c.cancelled_at, '%Y-%m') AS RevenueMonth,
       COUNT(*) AS CancelledBookings,
       SUM(c.refund_amount) AS RefundAmount,
       ROUND(AVG(c.refund_percent), 1) AS AvgRefundPercent,
       SUM(c.refund_amount) / NULLIF(SUM(b.total_amount), 0) AS RefundRatio
  FROM cancellations c
  JOIN bookings b ON b.booking_id = c.booking_id
 GROUP BY DATE_FORMAT(c.cancelled_at, '%Y-%m')
 ORDER BY RevenueMonth DESC
 LIMIT ?;

-- Q18: one timeline of confirmed and cancelled bookings. UNION ALL, not UNION,
-- because the two branches describe different events and must not be de-duplicated.
-- name: ActivityFeed :many
SELECT b.booking_id AS BookingID,
       'CONFIRMED' AS Event,
       m.title AS MovieTitle,
       p.amount AS Amount,
       p.paid_at AS HappenedAt
  FROM payments p
  JOIN bookings b ON b.booking_id = p.booking_id
  JOIN shows sh   ON sh.show_id = b.show_id
  JOIN movies m   ON m.movie_id = sh.movie_id
 WHERE p.status = 'SUCCESS'
UNION ALL
SELECT c.booking_id,
       'CANCELLED',
       m.title,
       c.refund_amount,
       c.cancelled_at
  FROM cancellations c
  JOIN bookings b ON b.booking_id = c.booking_id
  JOIN shows sh   ON sh.show_id = b.show_id
  JOIN movies m   ON m.movie_id = sh.movie_id
 ORDER BY HappenedAt DESC
 LIMIT ?;

-- Q4: an active title with nothing scheduled in the next seven days. The window
-- is a constant in the statement on purpose: a dashboard alert is not a range
-- the caller gets to widen.
-- name: MoviesWithoutShows :many
SELECT m.movie_id AS MovieID,
       m.title AS Title,
       DATE_FORMAT(m.release_date, '%Y-%m-%d') AS ReleaseDate
  FROM movies m
 WHERE m.is_active = 1
   AND NOT EXISTS (
        SELECT 1 FROM shows sh
         WHERE sh.movie_id = m.movie_id
           AND sh.status = 'SCHEDULED'
           AND sh.show_datetime BETWEEN NOW() AND NOW() + INTERVAL 7 DAY
   )
 ORDER BY m.title
 LIMIT ?;

-- Q8: customers who have never held a booking. NOT EXISTS rather than a LEFT
-- JOIN with IS NULL, so the optimizer can stop at the first match.
-- name: InactiveCustomers :many
SELECT u.user_id AS UserID,
       u.name AS Name,
       DATE_FORMAT(u.created_at, '%Y-%m-%d %H:%i') AS CreatedAt
  FROM v_users_safe u
 WHERE u.role = 'CUSTOMER'
   AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.user_id = u.user_id)
 ORDER BY u.created_at
 LIMIT ?;

-- ===========================================================================
-- Admin catalogue CRUD (plan 20, DML through gms_admin)
--
-- admin_role has SELECT + INSERT + UPDATE and is deliberately denied DELETE, so
-- the DELETE the plan asks for is a soft one: is_active = 0 on the catalogue
-- tables that carry that column. pricing_rules cannot be retired (no column)
-- and shows are "deleted" through sp_cancel_show, which refunds and frees seats
-- atomically instead of leaving orphans.
--
-- Every list doubles as a fetch: (? IS NULL OR id = ?) with NULL meaning "all
-- rows", which is the same double-bound filter the customer catalog uses.
-- ===========================================================================

-- name: AdminListCities :many
SELECT city_id AS CityID, name AS Name, state AS State, is_active AS IsActive
  FROM cities
 WHERE (? IS NULL OR city_id = ?)
 ORDER BY name
 LIMIT ?;

-- name: CreateCity :execrows
INSERT INTO cities (name, state) VALUES (?, ?);

-- name: UpdateCity :execrows
UPDATE cities SET name = ?, state = ? WHERE city_id = ?;

-- name: RetireCity :execrows
UPDATE cities SET is_active = 0 WHERE city_id = ? AND is_active = 1;

-- name: AdminListTheatres :many
SELECT theatre_id AS TheatreID, city_id AS CityID, name AS Name,
       address AS Address, is_active AS IsActive
  FROM theatres
 WHERE (? IS NULL OR theatre_id = ?)
 ORDER BY name
 LIMIT ?;

-- name: CreateTheatre :execrows
INSERT INTO theatres (city_id, name, address) VALUES (?, ?, ?);

-- name: UpdateTheatre :execrows
UPDATE theatres SET city_id = ?, name = ?, address = ? WHERE theatre_id = ?;

-- name: RetireTheatre :execrows
UPDATE theatres SET is_active = 0 WHERE theatre_id = ? AND is_active = 1;

-- name: AdminListMovies :many
SELECT m.movie_id AS MovieID, m.tmdb_id AS TmdbID, m.title AS Title,
       m.overview AS Overview, m.runtime AS Runtime,
       DATE_FORMAT(m.release_date, '%Y-%m-%d') AS ReleaseDate,
       m.rating AS Rating, m.poster_path AS PosterPath,
       m.backdrop_path AS BackdropPath, m.certificate AS Certificate,
       m.is_active AS IsActive
  FROM movies m
 WHERE (? IS NULL OR m.movie_id = ?)
 ORDER BY m.title
 LIMIT ?;

-- name: CreateMovie :execrows
INSERT INTO movies (tmdb_id, title, overview, runtime, release_date, rating,
                    poster_path, backdrop_path, certificate)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);

-- name: UpdateMovie :execrows
UPDATE movies
   SET tmdb_id = ?, title = ?, overview = ?, runtime = ?, release_date = ?,
       rating = ?, poster_path = ?, backdrop_path = ?, certificate = ?
 WHERE movie_id = ?;

-- name: RetireMovie :execrows
UPDATE movies SET is_active = 0 WHERE movie_id = ? AND is_active = 1;

-- name: AdminListShows :many
SELECT sh.show_id AS ShowID, sh.movie_id AS MovieID, sh.screen_id AS ScreenID,
       sh.show_datetime AS ShowDatetime, sh.duration_min AS DurationMin,
       sh.base_price AS BasePrice, sh.status AS Status
  FROM shows sh
 WHERE (? IS NULL OR sh.show_id = ?)
 ORDER BY sh.show_datetime DESC
 LIMIT ?;

-- name: CreateShow :execrows
INSERT INTO shows (movie_id, screen_id, show_datetime, duration_min, base_price)
VALUES (?, ?, ?, ?, ?);

-- name: UpdateShow :execrows
UPDATE shows
   SET movie_id = ?, screen_id = ?, show_datetime = ?, duration_min = ?, base_price = ?
 WHERE show_id = ?;

-- name: CancelShow :execrows
-- The plan's DELETE on a show is sp_cancel_show, not an UPDATE of status: it
-- refunds CONFIRMED bookings and frees the seats in one transaction, which is
-- what conservation of money and seat inventory requires.
CALL sp_cancel_show(?, ?);

-- name: AdminListPricingRules :many
SELECT rule_id AS RuleID, day_type AS DayType, time_band AS TimeBand,
       multiplier AS Multiplier
  FROM pricing_rules
 WHERE (? IS NULL OR rule_id = ?)
 ORDER BY day_type, time_band
 LIMIT ?;

-- name: CreatePricingRule :execrows
INSERT INTO pricing_rules (day_type, time_band, multiplier) VALUES (?, ?, ?);

-- name: UpdatePricingRule :execrows
UPDATE pricing_rules SET day_type = ?, time_band = ?, multiplier = ? WHERE rule_id = ?;

-- name: AdminListCoupons :many
SELECT coupon_id AS CouponID, code AS Code, discount_type AS DiscountType,
       discount_value AS DiscountValue, min_amount AS MinAmount,
       max_uses AS MaxUses, used_count AS UsedCount,
       valid_from AS ValidFrom, valid_to AS ValidTo, is_active AS IsActive
  FROM coupons
 WHERE (? IS NULL OR coupon_id = ?)
 ORDER BY code
 LIMIT ?;

-- name: CreateCoupon :execrows
-- used_count is deliberately absent: it is maintained by redemptions, and a
-- hand-set value would break the CHECK that caps it at max_uses.
INSERT INTO coupons (code, discount_type, discount_value, min_amount, max_uses,
                     valid_from, valid_to)
VALUES (?, ?, ?, ?, ?, ?, ?);

-- name: UpdateCoupon :execrows
UPDATE coupons
   SET code = ?, discount_type = ?, discount_value = ?, min_amount = ?,
       max_uses = ?, valid_from = ?, valid_to = ?
 WHERE coupon_id = ?;

-- name: RetireCoupon :execrows
UPDATE coupons SET is_active = 0 WHERE coupon_id = ? AND is_active = 1;

-- name: AdminListFood :many
SELECT item_id AS ItemID, name AS Name, category AS Category, price AS Price,
       is_veg AS IsVeg, available AS Available, is_active AS IsActive
  FROM food_items
 WHERE (? IS NULL OR item_id = ?)
 ORDER BY name
 LIMIT ?;

-- name: CreateFoodItem :execrows
INSERT INTO food_items (name, category, price, is_veg, available)
VALUES (?, ?, ?, ?, ?);

-- name: UpdateFoodItem :execrows
UPDATE food_items
   SET name = ?, category = ?, price = ?, is_veg = ?, available = ?
 WHERE item_id = ?;

-- name: RetireFoodItem :execrows
UPDATE food_items SET is_active = 0 WHERE item_id = ? AND is_active = 1;
