-- 0002_views.sql | run as gms_migrator | all views are SQL SECURITY DEFINER (the MySQL default, stated explicitly):
-- the caller needs SELECT on the VIEW only; the definer's rights read the base tables. That is what lets the
-- customer role see seat/show data while holding zero grants on any base table.
USE grabmyseat;

-- Expiry is evaluated at READ time: a lapsed lock reads as AVAILABLE even before the sweep event cleans it.
CREATE OR REPLACE SQL SECURITY DEFINER VIEW v_seat_status AS
SELECT ss.show_seat_id, ss.show_id, ss.seat_id, ss.price,
       CASE WHEN ss.status = 'LOCKED' AND ss.locked_until < NOW() THEN 'AVAILABLE' ELSE ss.status END AS effective_status,
       CASE WHEN ss.status = 'LOCKED' AND ss.locked_until >= NOW() THEN ss.locked_by END    AS locked_by,
       CASE WHEN ss.status = 'LOCKED' AND ss.locked_until >= NOW() THEN ss.locked_until END AS locked_until
FROM show_seats ss;

-- Seat map = v_seat_status + geometry/tier (supporting view: lets the customer pool draw a seat map with no base-table grant).
CREATE OR REPLACE SQL SECURITY DEFINER VIEW v_seat_map AS
SELECT v.show_seat_id, v.show_id, v.seat_id, v.price, v.effective_status, v.locked_by, v.locked_until,
       s.row_label, s.seat_number, t.name AS tier_name
FROM v_seat_status v
JOIN seats s      ON s.seat_id = v.seat_id
JOIN seat_tiers t ON t.tier_id = s.tier_id;

-- One scan of a show's seats via LATERAL, filtered by the outer WHERE before the aggregate runs.
CREATE OR REPLACE SQL SECURITY DEFINER VIEW v_show_availability AS
SELECT sh.show_id, sh.movie_id, m.title AS movie_title, t.name AS theatre_name, c.name AS city_name,
       sc.name AS screen_name, sh.show_datetime AS starts_at,
       cnt.total_seats, cnt.available, cnt.locked, cnt.booked
FROM shows sh
JOIN movies m   ON m.movie_id = sh.movie_id
JOIN screens sc ON sc.screen_id = sh.screen_id
JOIN theatres t ON t.theatre_id = sc.theatre_id
JOIN cities c   ON c.city_id = t.city_id
JOIN LATERAL (
  SELECT COUNT(*) AS total_seats,
         COALESCE(SUM(v.effective_status = 'AVAILABLE'), 0) AS available,
         COALESCE(SUM(v.effective_status = 'LOCKED'), 0)    AS locked,
         COALESCE(SUM(v.effective_status = 'BOOKED'), 0)    AS booked
  FROM v_seat_status v WHERE v.show_id = sh.show_id
) cnt
WHERE sh.status = 'SCHEDULED';

CREATE OR REPLACE SQL SECURITY DEFINER VIEW v_show_header AS
SELECT sh.show_id, sh.show_datetime, sh.end_datetime, sh.base_price, sh.status,
       m.movie_id, m.title AS movie_title, m.runtime, m.poster_path, m.certificate,
       sh.screen_id, sc.name AS screen_name, t.theatre_id, t.name AS theatre_name, c.name AS city_name
FROM shows sh
JOIN movies m   ON m.movie_id = sh.movie_id
JOIN screens sc ON sc.screen_id = sh.screen_id
JOIN theatres t ON t.theatre_id = sc.theatre_id
JOIN cities c   ON c.city_id = t.city_id;

CREATE OR REPLACE SQL SECURITY DEFINER VIEW v_cities_public AS
SELECT city_id, name, state, is_active FROM cities WHERE is_active = 1;

CREATE OR REPLACE SQL SECURITY DEFINER VIEW v_food_public AS
SELECT item_id, name, category, price, is_veg, available, is_active
FROM food_items WHERE is_active = 1 AND available = 1;

CREATE OR REPLACE SQL SECURITY DEFINER VIEW v_movies_public AS
SELECT m.movie_id, m.tmdb_id, m.title, m.overview, m.runtime, m.release_date, m.rating,
       m.poster_path, m.backdrop_path, m.certificate,
       (SELECT GROUP_CONCAT(g.name ORDER BY g.name SEPARATOR ', ') FROM movie_genres mg
          JOIN genres g ON g.genre_id = mg.genre_id WHERE mg.movie_id = m.movie_id)       AS genres,
       (SELECT GROUP_CONCAT(l.name ORDER BY l.name SEPARATOR ', ') FROM movie_languages ml
          JOIN languages l ON l.language_id = ml.language_id WHERE ml.movie_id = m.movie_id) AS languages
FROM movies m WHERE m.is_active = 1;

CREATE OR REPLACE SQL SECURITY DEFINER VIEW v_movie_cast AS
SELECT mc.movie_id, p.name AS person_name, mc.role, mc.billing_order
FROM movie_cast mc JOIN cast_crew p ON p.person_id = mc.person_id;

-- Exposes the display name only: never email or hash.
CREATE OR REPLACE SQL SECURITY DEFINER VIEW v_reviews_public AS
SELECT r.review_id, r.movie_id, u.name AS reviewer, r.rating, r.comment, r.created_at
FROM reviews r JOIN users u ON u.user_id = r.user_id;

CREATE OR REPLACE SQL SECURITY DEFINER VIEW v_movie_ratings AS
SELECT m.movie_id, m.title, ROUND(AVG(r.rating), 2) AS avg_rating, COUNT(r.review_id) AS review_count
FROM movies m LEFT JOIN reviews r ON r.movie_id = m.movie_id
GROUP BY m.movie_id, m.title;

-- Net revenue from the payment ledger: SUCCESS adds, REFUNDED subtracts. Grouped by the month of the SHOW.
CREATE OR REPLACE SQL SECURITY DEFINER VIEW v_theatre_revenue AS
SELECT t.theatre_id, t.name AS theatre_name, DATE_FORMAT(sh.show_datetime, '%Y-%m') AS revenue_month,
       SUM(CASE p.status WHEN 'SUCCESS' THEN p.amount WHEN 'REFUNDED' THEN -p.amount ELSE 0 END) AS revenue,
       COUNT(DISTINCT CASE WHEN b.status = 'CONFIRMED' THEN b.booking_id END) AS bookings_confirmed
FROM payments p
JOIN bookings b ON b.booking_id = p.booking_id
JOIN shows sh   ON sh.show_id = b.show_id
JOIN screens sc ON sc.screen_id = sh.screen_id
JOIN theatres t ON t.theatre_id = sc.theatre_id
GROUP BY t.theatre_id, t.name, DATE_FORMAT(sh.show_datetime, '%Y-%m');

-- Never carries email/password_hash/phone.
CREATE OR REPLACE SQL SECURITY DEFINER VIEW v_users_safe AS
SELECT user_id, name, role, created_at FROM users;

-- ALL users' bookings (has a user_id column): admin-only. Customers get the same rows via sp_user_bookings(user_id).
CREATE OR REPLACE SQL SECURITY DEFINER VIEW v_user_booking_history AS
SELECT b.booking_id, b.user_id, b.show_id, b.status, b.total_amount, b.created_at,
       sh.show_datetime AS starts_at, m.title AS movie_title, t.name AS theatre_name,
       (SELECT COUNT(*) FROM booking_seats bs WHERE bs.booking_id = b.booking_id) AS seat_count,
       (SELECT MIN(ss.locked_until) FROM booking_seats bs JOIN show_seats ss ON ss.show_seat_id = bs.show_seat_id
         WHERE bs.booking_id = b.booking_id AND b.status = 'PENDING' AND ss.status = 'LOCKED') AS locked_until
FROM bookings b
JOIN shows sh   ON sh.show_id = b.show_id
JOIN movies m   ON m.movie_id = sh.movie_id
JOIN screens sc ON sc.screen_id = sh.screen_id
JOIN theatres t ON t.theatre_id = sc.theatre_id;

-- Admin read path for the audit trail (the table itself is append-only and ungranted).
CREATE OR REPLACE SQL SECURITY DEFINER VIEW v_audit_log AS
SELECT log_id, entity, entity_id, old_status, new_status, changed_by, changed_at FROM audit_log;
