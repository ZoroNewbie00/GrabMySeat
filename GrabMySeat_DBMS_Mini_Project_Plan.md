# GrabMySeat: Movie Ticket Booking System (DBMS Mini Project)

Complete project blueprint: architecture, database design, features, security and execution plan.

> **Note on this version:** Sections 1 to 16 are the original plan converted to Markdown (with the router decision updated to **Gin**). Sections 17 to 21 are **new additions**: frontend polish and setup tips, Gin backend structure, the full API design, a page-to-API-to-SQL map, and gaps to fix. Sections 3, 4, 6, 8 and 12 also received small additions, marked **(Added)**, that fix the five biggest gaps: login/register procedures, complete admin grants, event scheduler in Docker, expired-lock handling on reads, and seed data size. Sections 22 to 25 add more feature ideas, a full security hardening plan, reliability, testing and demo readiness, and a prioritised scope plan. A few earlier snippets were corrected for security (ticket codes, seat id list, MySQL port binding, lock owner exposure).

| Item | Details |
| --- | --- |
| Subject | Database Management Systems (DBMS), mini project |
| Database | MySQL 8 (mandatory; SQL must be shown in code on request) |
| Backend | Go with **Gin** (REST API, SSE), sqlx / sqlc, golang-migrate |
| Frontend | React + Vite + Tailwind, BookMyShow-inspired UI |
| Auth | JWT signed with RSA (RS256), bcrypt password hashing |
| Roles | ADMIN and CUSTOMER, enforced with DCL (GRANT / REVOKE) and TCL-based transactions |
| Messaging | Kafka (events, waitlist notifications, SSE fan-out) |
| Movie data | TMDB API (now playing in India), imported into MySQL |
| Team / Deadlines | To be filled in: ____________________ |

---

## Contents

1. Project overview and guiding principles
2. Syllabus-to-project mapping
3. Tech stack and architecture
4. Authentication and role-based access (JWT RSA, bcrypt, DCL)
5. Database design (entities, constraints, normalisation, indexes)
6. Headline feature: seat lock and resume-booking flow
7. Feature list mapped to SQL
8. SQL objects: views, triggers, procedures, events, query catalog
9. Transactions, concurrency and security (TCL)
10. Kafka usage
11. Frontend design (GrabMySeat look and the SQL Inspector)
12. Real movie data (TMDB) and seed data
13. Deliverables, repository layout and report outline
14. Viva preparation
15. Execution roadmap
16. Open items
17. **(New)** Frontend: making it flashy and clean
18. **(New)** Frontend setup tips (Vite, Tailwind, CORS, proxy)
19. **(New)** Gin backend structure and code skeletons
20. **(New)** Full API design
21. **(New)** Page-to-API-to-SQL map, and gaps to fix
22. **(New)** More features and ideas (prioritised)
23. **(New)** Security hardening plan
24. **(New)** Reliability, operations, testing and demo readiness
25. **(New)** Scope control and updated plan

---

## 1. Project overview and guiding principles

We are building **GrabMySeat**, an online movie ticket booking platform inspired by BookMyShow. Customers browse movies playing in their city, pick a show, choose seats on a live seat map, pay, and receive a QR e-ticket. Admins manage movies, theatres, shows, pricing, coupons and food, and view analytics.

### Assignment requirements

- The project must **cover everything taught** in the DBMS course.
- It needs a **frontend and a backend**; an ORM is allowed but optional.
- The database **must be MySQL**, and the SQL must be **shown in code** when the teacher asks.
- Chosen topic: **GrabMySeat**, a BookMyShow-type system with a Go backend.

### Guiding principles to maximise marks

- **The database is the centre of the project.** Business rules live in constraints, triggers, procedures and transactions, not only in Go code.
- **Every syllabus topic must be visible** somewhere in the project, and we must be able to point to it in seconds.
- **Hand-written SQL over ORM.** We use sqlx or sqlc so the queries are explicit. GORM hides SQL, which works against the viva.
- **Be demo-ready.** A one-click SQL Inspector in the UI, a concurrency test script, and a permission-denied demo.
- **Document as we build.** ER diagram, normalisation, query catalog and screenshots are collected along the way, not at the end.

### Scope decisions made so far

- **MongoDB is not used.** Reviews and activity logs live in MySQL (`reviews`, `audit_log`).
- Auth is **JWT with RSA keys plus bcrypt**.
- Exactly **two roles**: admin and customer, implemented through **DCL and TCL** at database level.
- All brainstormed features are included: dynamic pricing, coupons, cancellation refunds, max 10 seats, live seat map, food combos, admin analytics, waitlist, QR e-ticket.
- Payment is **simulated** with a mock gateway (success / failure). No real card data is ever handled.
- Router decision: **Gin** (with React + Vite frontend).

---

## 2. Syllabus-to-project mapping

The lab sheet is effectively the marking scheme. This table shows where each experiment shows up in the project.

| Exp | Topic | CO | Where it appears in the project |
| --- | --- | --- | --- |
| 1 | Create and populate a database (with constraints) | CO2 | `schema.sql`: all tables with PK, composite PK, FK (with ON DELETE rules), UNIQUE, CHECK, NOT NULL, DEFAULT, ENUM; `seed.sql` and the TMDB import |
| 2 | DML (INSERT, UPDATE, DELETE, SELECT) | CO2 | Admin CRUD for movies, theatres, shows, coupons, food; booking and cancellation writes; seed scripts |
| 3 | SQL queries and operators | CO2 | Search and filters: LIKE, BETWEEN, IN, IS NULL, AND/OR/NOT, date functions |
| 4 | Joins, aggregate functions, nested queries | CO2 | Query catalog (section 8): inner, left, self joins, GROUP BY / HAVING, correlated subqueries, EXISTS |
| 5 | Views and triggers | CO2 | Views for availability, revenue, ratings, history; triggers for seat rules and audit |
| 6 | MongoDB CRUD operations | CO2 | **Not part of the mini project** (team decision). It remains a separate lab experiment |
| Mid-sem | Practical examination | - | Schedule falls between Exp 6 and Exp 7, so the schema and ER should be roughly ready right after it |
| 7 | Mini project: requirement analysis, ER and schema | CO1 | Requirement list, ER diagram, relational schema, normalisation proof (sections 5 and 13) |
| 8 | Mini project: SQL query implementation | CO2 | Query catalog with 20+ queries wired to real UI features and the admin dashboard |
| 9 | Mini project: procedures, views and triggers | CO2 | Stored procedures, functions, cursor procedure, triggers, event scheduler (section 8) |
| 10 | Transaction management and security | CO4, CO5 | TCL in every write path, isolation levels, concurrency demo, DCL roles, bcrypt, JWT RSA, prepared statements |
| Review | Project review | CO1-CO5 | Progress demo with report draft, ER diagram and working booking flow |
| Final | Project demonstration and Viva-I | CO1-CO5 | Full demo script and viva answers (sections 13 and 14) |

---

## 3. Tech stack and architecture

| Layer | Choice | Notes |
| --- | --- | --- |
| Frontend | React + Vite + Tailwind CSS | BookMyShow-like UI, seat map, SSE client, QR display |
| Backend | Go with **Gin** | REST API, middleware for JWT and roles, SSE endpoint |
| DB access | sqlx or sqlc | Explicit SQL files; avoid GORM so queries are visible |
| Migrations | golang-migrate | Versioned `.sql` files for schema, procedures, triggers, grants |
| Database | MySQL 8 | Needs 8.x for CTEs, window functions, SKIP LOCKED, roles and CHECK enforcement |
| Auth | golang-jwt/jwt/v5 (RS256), x/crypto/bcrypt | Asymmetric JWT, hashed passwords |
| Messaging | Kafka | Events and notifications; never in the critical booking path |
| Real time | Server-Sent Events (SSE) | Live seat map; WebSocket is an alternative |
| QR | skip2/go-qrcode or qrcode.react | Encodes the booking `ticket_code` |
| Dev environment | Docker Compose | MySQL, Kafka (with broker), backend, frontend in one command. **(Added)** MySQL must start with `--event-scheduler=ON` (see section 6.1) |

### Why React works with a Go/Gin backend

The frontend and backend only talk through a REST API (JSON over HTTP), so the frontend framework does not care what language the backend uses. Gin serves JSON endpoints, React fetches them. React was chosen over Svelte because of its much larger ecosystem (seat maps, carousels, date pickers, modals, animation libraries), far more tutorials for debugging, and because the real BookMyShow web UI is itself React-based. For a DBMS project the frontend should be the least risky part.

### High-level flow

1. The React app calls the Go REST API with an RS256-signed access token.
2. Middleware verifies the token with the **public key** and reads the role claim.
3. Go picks a **connection pool** based on the role: `gms_customer` or `gms_admin` MySQL user.
4. Writes go through **stored procedures** inside transactions; reads use **views**.
5. After a commit, Go publishes events to Kafka and the SSE hub pushes seat changes to browsers watching that show.
6. Kafka consumers write notifications (waitlist, confirmation) and trigger SSE messages.

---

## 4. Authentication and role-based access

### JWT with RSA and bcrypt

- Generate an RSA key pair. The **private key signs** tokens at login; the **public key verifies** them on every request. Keys are loaded from env or files and never committed to git.
- Use **RS256** with `golang-jwt/jwt/v5`. Claims: `sub` (user id), `role` (ADMIN or CUSTOMER), `exp`, `iat`.
- Short-lived **access token (about 15 minutes)** plus a **refresh token**. Only the **hash** of the refresh token is stored in `refresh_tokens`.
- Passwords are hashed with **bcrypt** (cost 10-12). Plain passwords are never stored or logged.
- Add login rate limiting and validate all input.

### Roles implemented with DCL

Role checks in Go are not enough for a DBMS project. We enforce the two roles inside MySQL using DCL so the database itself refuses illegal actions.

- `CREATE ROLE customer_role, admin_role;` then grant privileges to the roles.
- Create two MySQL users, `gms_customer` and `gms_admin`, and assign each its role.
- Go keeps **two connection pools**, one per MySQL user, and chooses the pool from the JWT role.
- **Customer** privileges: SELECT on public views, EXECUTE on booking procedures. No direct writes to core tables.
- **Admin** privileges: full DML on catalog tables (movies, theatres, shows, coupons, food) and SELECT on analytics views. No DROP or ALTER.
- Booking procedures use `SQL SECURITY DEFINER` so customers can run them without table-level write rights.

```sql
CREATE ROLE 'customer_role', 'admin_role';

-- Customer: read public views, run booking procedures only
GRANT SELECT  ON grabmyseat.v_movies_public      TO 'customer_role';
GRANT SELECT  ON grabmyseat.v_show_availability  TO 'customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_lock_seats      TO 'customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_confirm_booking TO 'customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_cancel_booking  TO 'customer_role';

-- Admin: manage catalog, read analytics
GRANT SELECT, INSERT, UPDATE, DELETE ON grabmyseat.movies   TO 'admin_role';
GRANT SELECT, INSERT, UPDATE, DELETE ON grabmyseat.shows    TO 'admin_role';
GRANT SELECT, INSERT, UPDATE, DELETE ON grabmyseat.coupons  TO 'admin_role';
GRANT SELECT ON grabmyseat.v_theatre_revenue TO 'admin_role';

CREATE USER 'gms_customer'@'%' IDENTIFIED BY '<secret>';
CREATE USER 'gms_admin'@'%'    IDENTIFIED BY '<secret>';

GRANT 'customer_role' TO 'gms_customer'@'%';
GRANT 'admin_role'    TO 'gms_admin'@'%';
SET DEFAULT ROLE ALL TO 'gms_customer'@'%', 'gms_admin'@'%';

-- Revoke demo
REVOKE DELETE ON grabmyseat.movies FROM 'admin_role';
```

> **Viva demo:** Run `DELETE FROM movies` through the customer pool and show MySQL rejecting it with a permission-denied error (1142). Then show `SHOW GRANTS FOR 'gms_customer'@'%'`.

### 4.1 (Added) Login and register without table access

Before login, Go does not know the role yet, and `customer_role` has **no SELECT on `users`**. So all auth database work goes through `SQL SECURITY DEFINER` procedures, called on the **customer pool**. The procedures run with the definer's table rights, while the caller only needs EXECUTE.

```sql
DELIMITER //

-- Register: role is hard-coded, so nobody can self-register as ADMIN
CREATE PROCEDURE sp_register_user(
  IN p_name VARCHAR(100), IN p_email VARCHAR(150),
  IN p_hash VARCHAR(255), IN p_phone VARCHAR(20))
SQL SECURITY DEFINER
BEGIN
  INSERT INTO users (name, email, password_hash, phone, role)
  VALUES (p_name, p_email, p_hash, p_phone, 'CUSTOMER');
  SELECT LAST_INSERT_ID() AS user_id;
END//

-- Login lookup: Go compares the bcrypt hash, MySQL never sees the plain password
CREATE PROCEDURE sp_get_user_for_login(IN p_email VARCHAR(150))
SQL SECURITY DEFINER
BEGIN
  SELECT user_id, password_hash, role FROM users WHERE email = p_email;
END//

-- Refresh token handling (only the hash is ever stored)
CREATE PROCEDURE sp_store_refresh_token(
  IN p_user_id INT, IN p_token_hash CHAR(64), IN p_expires_at DATETIME)
SQL SECURITY DEFINER
BEGIN
  INSERT INTO refresh_tokens (user_id, token_hash, expires_at, revoked)
  VALUES (p_user_id, p_token_hash, p_expires_at, 0);
END//

CREATE PROCEDURE sp_get_refresh_token(IN p_token_hash CHAR(64))
SQL SECURITY DEFINER
BEGIN
  SELECT rt.user_id, u.role
    FROM refresh_tokens rt
    JOIN users u ON u.user_id = rt.user_id
   WHERE rt.token_hash = p_token_hash
     AND rt.revoked = 0
     AND rt.expires_at > NOW();
END//

CREATE PROCEDURE sp_revoke_refresh_token(IN p_token_hash CHAR(64))
SQL SECURITY DEFINER
BEGIN
  UPDATE refresh_tokens SET revoked = 1 WHERE token_hash = p_token_hash;
END//

DELIMITER ;

GRANT EXECUTE ON PROCEDURE grabmyseat.sp_register_user        TO 'customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_get_user_for_login   TO 'customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_store_refresh_token  TO 'customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_get_refresh_token    TO 'customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_revoke_refresh_token TO 'customer_role';
```

Notes:

- The procedures must be created by an account that has table privileges (the migration user or root), not by `gms_customer`. That account becomes the definer.
- Admin login uses the **same** `sp_get_user_for_login`; the pool for later requests is chosen from the returned `role`.
- Go flow: `CALL sp_get_user_for_login(?)`, then `bcrypt.CompareHashAndPassword`, then sign the RS256 token, then `CALL sp_store_refresh_token(...)`. Run a dummy bcrypt compare when the email is not found so response time does not reveal which emails exist.
- Admin accounts are created by the seed script, never by the public register endpoint.

### 4.2 (Added) Complete admin grants

The short admin block earlier in this section is only an example. The admin API in section 20 needs the full set below, which belongs in `security.sql` (it replaces the partial admin block). MySQL's `GRANT` accepts one table per statement.

```sql
-- Catalogue CRUD
GRANT SELECT, INSERT, UPDATE, DELETE ON grabmyseat.movies           TO 'admin_role';
GRANT SELECT, INSERT, UPDATE, DELETE ON grabmyseat.genres           TO 'admin_role';
GRANT SELECT, INSERT, UPDATE, DELETE ON grabmyseat.movie_genres     TO 'admin_role';
GRANT SELECT, INSERT, UPDATE, DELETE ON grabmyseat.languages        TO 'admin_role';
GRANT SELECT, INSERT, UPDATE, DELETE ON grabmyseat.movie_languages  TO 'admin_role';
GRANT SELECT, INSERT, UPDATE, DELETE ON grabmyseat.cast_crew        TO 'admin_role';
GRANT SELECT, INSERT, UPDATE, DELETE ON grabmyseat.movie_cast       TO 'admin_role';
GRANT SELECT, INSERT, UPDATE, DELETE ON grabmyseat.theatres         TO 'admin_role';
GRANT SELECT, INSERT, UPDATE, DELETE ON grabmyseat.screens          TO 'admin_role';
GRANT SELECT, INSERT, UPDATE, DELETE ON grabmyseat.seat_tiers       TO 'admin_role';
GRANT SELECT, INSERT, UPDATE, DELETE ON grabmyseat.seats            TO 'admin_role';
GRANT SELECT, INSERT, UPDATE, DELETE ON grabmyseat.shows            TO 'admin_role';
GRANT SELECT, INSERT, UPDATE, DELETE ON grabmyseat.pricing_rules    TO 'admin_role';
GRANT SELECT, INSERT, UPDATE, DELETE ON grabmyseat.refund_policies  TO 'admin_role';
GRANT SELECT, INSERT, UPDATE, DELETE ON grabmyseat.coupons          TO 'admin_role';
GRANT SELECT, INSERT, UPDATE, DELETE ON grabmyseat.food_items       TO 'admin_role';

-- Read-only operational data (reports, dashboards)
GRANT SELECT ON grabmyseat.bookings            TO 'admin_role';
GRANT SELECT ON grabmyseat.booking_seats       TO 'admin_role';
GRANT SELECT ON grabmyseat.booking_food        TO 'admin_role';
GRANT SELECT ON grabmyseat.payments            TO 'admin_role';
GRANT SELECT ON grabmyseat.cancellations       TO 'admin_role';
GRANT SELECT ON grabmyseat.coupon_redemptions  TO 'admin_role';
GRANT SELECT ON grabmyseat.waitlist            TO 'admin_role';
GRANT SELECT ON grabmyseat.reviews             TO 'admin_role';
GRANT SELECT ON grabmyseat.show_seats          TO 'admin_role';
GRANT SELECT ON grabmyseat.audit_log           TO 'admin_role';   -- read only: triggers write it

-- Column-level grant: the QR scanner may flip checked_in and nothing else on bookings
GRANT UPDATE (checked_in) ON grabmyseat.bookings TO 'admin_role';

-- Views (admin sees users only through a safe view with no password_hash)
GRANT SELECT ON grabmyseat.v_theatre_revenue   TO 'admin_role';
GRANT SELECT ON grabmyseat.v_show_availability TO 'admin_role';
GRANT SELECT ON grabmyseat.v_movie_ratings     TO 'admin_role';
GRANT SELECT ON grabmyseat.v_users_safe        TO 'admin_role';

-- Procedures
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_generate_shows       TO 'admin_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_daily_revenue_report TO 'admin_role';

-- Deliberately NOT granted: DROP, ALTER, CREATE, GRANT OPTION, any access to users.password_hash
```

```sql
CREATE VIEW v_users_safe AS
SELECT user_id, name, role, created_at FROM users;   -- no email, phone or password_hash
```

Viva points: admin can edit the catalogue but cannot rewrite history (`audit_log`, `payments` are read-only), and the scanner has a column-level privilege, which is a good example of least privilege.

---

## 5. Database design

### Entities

Target: roughly 28 tables, all in 3NF / BCNF.

| Table | Purpose and key columns |
| --- | --- |
| `users` | user_id PK, name, email UNIQUE, password_hash, phone, role ENUM(ADMIN, CUSTOMER), created_at |
| `refresh_tokens` | token_id, user_id FK, token_hash, expires_at, revoked |
| `cities` | city_id, name UNIQUE, state |
| `theatres` | theatre_id, city_id FK, name, address |
| `screens` | screen_id, theatre_id FK, name, UNIQUE(theatre_id, name), total_seats |
| `seat_tiers` | tier_id, name (REGULAR, PREMIUM, RECLINER), price_multiplier |
| `seats` | seat_id, screen_id FK, row_label, seat_number, tier_id FK, UNIQUE(screen_id, row_label, seat_number) |
| `movies` | movie_id, tmdb_id UNIQUE, title, overview, runtime, release_date, rating, poster_path, backdrop_path, certificate |
| `genres` / `movie_genres` | genre master and M:N link with composite PK (movie_id, genre_id) |
| `languages` / `movie_languages` | language master and M:N link |
| `cast_crew` / `movie_cast` | person master and M:N link with role (ACTOR, DIRECTOR) and billing order |
| `shows` | show_id, movie_id FK, screen_id FK, show_datetime, base_price CHECK(base_price > 0), UNIQUE(screen_id, show_datetime) |
| `pricing_rules` | rule_id, day_type (WEEKDAY, WEEKEND, HOLIDAY), time_band, multiplier |
| `show_seats` | show_seat_id, show_id FK, seat_id FK, status ENUM(AVAILABLE, LOCKED, BOOKED), price, locked_by FK, locked_until, UNIQUE(show_id, seat_id) |
| `bookings` | booking_id, user_id FK, show_id FK, status ENUM(PENDING, CONFIRMED, CANCELLED, EXPIRED), total_amount, coupon_id FK, ticket_code CHAR(32) UNIQUE (128-bit random, see section 23.4), checked_in, created_at |
| `booking_seats` | booking_id FK, show_seat_id FK, price_paid, composite PK |
| `food_items` / `booking_food` | food master with price, and per-booking lines with quantity and a price snapshot |
| `payments` | payment_id, booking_id FK, amount, method, status ENUM(INITIATED, SUCCESS, FAILED, REFUNDED), txn_ref, paid_at |
| `coupons` | coupon_id, code UNIQUE, discount_type, discount_value, min_amount, max_uses, used_count, valid_from, valid_to |
| `coupon_redemptions` | coupon_id, user_id, booking_id, UNIQUE(coupon_id, user_id) |
| `refund_policies` | policy_id, min_hours_before_show, refund_percent |
| `cancellations` | cancellation_id, booking_id FK, cancelled_at, refund_amount, reason |
| `waitlist` | waitlist_id, show_id FK, user_id FK, seats_wanted, tier_id, status ENUM(WAITING, NOTIFIED, FULFILLED, EXPIRED), created_at |
| `notifications` | notification_id, user_id FK, type, message, read_flag, created_at |
| `reviews` | review_id, user_id FK, movie_id FK, rating CHECK(1-10), comment, UNIQUE(user_id, movie_id); only users with a past confirmed booking may review (trigger) |
| `audit_log` | log_id, entity, entity_id, old_status, new_status, changed_by, changed_at (filled by triggers) |

### Constraint coverage checklist

- **Keys:** single and composite primary keys; foreign keys with explicit ON DELETE CASCADE / SET NULL / RESTRICT choices that we can justify.
- **Uniqueness:** `UNIQUE(show_id, seat_id)` guarantees a seat appears once per show; unique email, coupon code, ticket code.
- **Validation:** CHECK (positive prices, rating range, valid dates), NOT NULL, DEFAULT, ENUM. CHECK is enforced from MySQL 8.0.16.
- **Cross-row rules** that CHECK cannot express (for example the 10-seat limit) are implemented as triggers.

```sql
CREATE TABLE show_seats (
  show_seat_id  BIGINT AUTO_INCREMENT PRIMARY KEY,
  show_id       INT NOT NULL,
  seat_id       INT NOT NULL,
  status        ENUM('AVAILABLE','LOCKED','BOOKED') NOT NULL DEFAULT 'AVAILABLE',
  price         DECIMAL(8,2) NOT NULL CHECK (price > 0),
  locked_by     INT NULL,
  locked_until  DATETIME NULL,
  UNIQUE KEY uq_show_seat (show_id, seat_id),
  CONSTRAINT fk_ss_show FOREIGN KEY (show_id) REFERENCES shows(show_id) ON DELETE CASCADE,
  CONSTRAINT fk_ss_seat FOREIGN KEY (seat_id) REFERENCES seats(seat_id),
  CONSTRAINT fk_ss_user FOREIGN KEY (locked_by) REFERENCES users(user_id) ON DELETE SET NULL
);
```

### Normalisation notes for the report

- **1NF:** no repeating groups; genres, languages and cast are separate M:N tables instead of comma-separated columns.
- **2NF / 3NF:** theatre details are not repeated in shows; seat tier pricing lives in `seat_tiers`; coupon data is separate from bookings.
- **Deliberate snapshot columns:** `show_seats.price`, `booking_seats.price_paid` and `booking_food` unit price store the price at booking time on purpose, so later price changes do not rewrite history. Explain this in the viva as a controlled denormalisation.

### Indexes

- `show_seats (show_id, status)`: seat map and availability counts.
- `shows (movie_id, show_datetime)` and `shows (screen_id, show_datetime)`: listing and scheduling.
- `bookings (user_id, created_at)`: booking history.
- `show_seats (status, locked_until)`: expired-lock sweeps.
- Run `EXPLAIN` before and after adding indexes and put both outputs in the report.

---

## 6. Headline feature: seat lock and resume-booking flow

This is the feature that makes the project stand out. A user selects seats and they are held for a fixed window (10 minutes). If they leave and return within the window, their pending booking is still there and they can finish paying. If they do not return, the seats are released automatically and the waitlist is notified.

### Flow

1. User selects seats. Go calls `sp_lock_seats(user, show, seat_ids)`.
2. Inside one transaction the procedure runs `SELECT ... FOR UPDATE` on the requested `show_seats` rows (SKIP LOCKED is an option when we want non-blocking behaviour).
3. If any seat is not available (or its lock has expired), the transaction **rolls back** and the user is told which seats failed.
4. Otherwise the seats are set to LOCKED with `locked_by = user` and `locked_until = NOW() + INTERVAL 10 MINUTE`, and a PENDING booking is created. **Commit.**
5. The UI shows a countdown. If the user leaves and comes back inside the window, `GET /bookings/pending` returns the same booking and the lock is still theirs.
6. Payment success calls `sp_confirm_booking`: seats become BOOKED, booking becomes CONFIRMED, coupon usage is recorded, and the QR ticket is generated.
7. A MySQL **EVENT** runs every minute and calls `sp_release_expired_locks`, which frees expired locks, marks stale bookings EXPIRED, and queues waitlist notifications.

```sql
START TRANSACTION;

SELECT show_seat_id
  FROM show_seats
 WHERE show_id = ?
   AND seat_id IN (?, ?, ?)
   AND (status = 'AVAILABLE' OR (status = 'LOCKED' AND locked_until < NOW()))
 FOR UPDATE;
-- Go (or the procedure) checks row count = number of requested seats, else ROLLBACK

UPDATE show_seats
   SET status = 'LOCKED', locked_by = ?, locked_until = NOW() + INTERVAL 10 MINUTE
 WHERE show_id = ? AND seat_id IN (?, ?, ?);

INSERT INTO bookings (user_id, show_id, status, total_amount, ticket_code)
VALUES (?, ?, 'PENDING', ?, LOWER(HEX(RANDOM_BYTES(16))));   -- random ticket code, see section 23.4

COMMIT;
```

```sql
SET GLOBAL event_scheduler = ON;

CREATE EVENT ev_release_expired_locks
  ON SCHEDULE EVERY 1 MINUTE
  DO CALL sp_release_expired_locks();
```

### 6.1 (Added) Keep the event scheduler on in Docker

`SET GLOBAL event_scheduler = ON` is lost whenever MySQL restarts, and then expired locks stop being cleaned up with no error. Start MySQL with the flag in `docker-compose.yml` so it survives restarts:

```yaml
services:
  mysql:
    image: mysql:8.0
    command: ["--event-scheduler=ON"]
    environment:
      MYSQL_ROOT_PASSWORD: ${MYSQL_ROOT_PASSWORD}
      MYSQL_DATABASE: grabmyseat
    volumes:
      - mysql_data:/var/lib/mysql
    ports:
      - "127.0.0.1:3306:3306"   # loopback only; never publish MySQL to the network (section 23.7)

volumes:
  mysql_data:
```

If MySQL is installed directly on the demo machine instead, put `event_scheduler=ON` under `[mysqld]` in `my.cnf`.

Check it before every demo:

```sql
SHOW VARIABLES LIKE 'event_scheduler';                       -- should be ON
SHOW EVENTS FROM grabmyseat;                                        -- ev_release_expired_locks listed
```

Create the event itself in a migration file (not only by hand), so a fresh `docker compose up` rebuilds it.

### 6.2 (Added) Expired locks on the read path

The scheduler runs once a minute, so for up to a minute a seat can still say `LOCKED` after its `locked_until` has passed. The write path already handles this (`sp_lock_seats` treats expired locks as available), but the **seat map read** must too, otherwise users see ghost-locked seats. Use a view that computes the effective status:

```sql
CREATE OR REPLACE VIEW v_seat_status AS
SELECT ss.show_seat_id,
       ss.show_id,
       ss.seat_id,
       ss.price,
       CASE WHEN ss.status = 'LOCKED' AND ss.locked_until < NOW()
            THEN 'AVAILABLE' ELSE ss.status END            AS effective_status,
       CASE WHEN ss.status = 'LOCKED' AND ss.locked_until >= NOW()
            THEN ss.locked_by END                          AS locked_by,
       CASE WHEN ss.status = 'LOCKED' AND ss.locked_until >= NOW()
            THEN ss.locked_until END                       AS locked_until
  FROM show_seats ss;

GRANT SELECT ON grabmyseat.v_seat_status TO 'customer_role';
GRANT SELECT ON grabmyseat.v_seat_status TO 'admin_role';
```

- `GET /shows/:id/seats` reads from `v_seat_status`, always filtered by `show_id` so the `(show_id, status)` index is still used. Check with `EXPLAIN`.
- `v_show_availability` should count `effective_status`, not raw `status`, so the header numbers match the map.
- `locked_by` stays inside the backend: the API turns it into a boolean `mine` for the logged-in user and never sends other users' ids to the browser (section 23.4).
- `sp_release_expired_locks` should reset `status`, `locked_by` and `locked_until` together and publish a `seat_update` so open seat maps refresh.
- Frontend: when the checkout countdown reaches zero, refetch the seats and show an "expired" message.

---

## 7. Feature list mapped to SQL

| Feature | How it is built |
| --- | --- |
| Dynamic pricing | Price = `show.base_price` x tier multiplier x pricing-rule multiplier, computed by `fn_calculate_price(show_id, tier_id)` and stored in `show_seats.price` when seats are generated. Tiers (proposed): REGULAR 1.0, PREMIUM 1.4, RECLINER 2.0. Rules (proposed): weekday daytime 1.0, weekday evening 1.15, weekend 1.25, holiday evening 1.4. Values are editable by admin. |
| Coupons with limits and expiry | `coupons` holds type (flat or percent), value, min amount, max_uses, used_count, valid_from, valid_to. `coupon_redemptions` has UNIQUE(coupon_id, user_id) so one user cannot reuse a code. Redemption locks the coupon row with `FOR UPDATE` so two simultaneous users cannot exceed max_uses. |
| Cancellation and time-based refunds | `refund_policies` maps hours-before-show to refund percent. Proposed: 24h or more: 90%, 6-24h: 50%, 2-6h: 25%, under 2h: 0%. `fn_refund_amount(booking_id)` looks up the right band; `sp_cancel_booking` runs in a transaction: update booking, insert cancellations, mark payment refunded, free seats. A trigger writes to `audit_log` and the waitlist procedure is called after seats are freed. |
| Max 10 seats per booking | BEFORE INSERT trigger on `booking_seats` counts existing rows for the booking and raises `SIGNAL SQLSTATE '45000'` when the limit would be exceeded. Go also validates in the API for a friendly error. |
| Live seat map (SSE / WebSocket) | Go exposes `GET /shows/{id}/seats/stream`. After a lock, confirm, cancel or expiry commits, the change is pushed to every browser watching that show. When Kafka is used, consumers of `seat.events` feed the SSE hub. |
| Food combos | `food_items` (name, price, category, available) and `booking_food` (booking, item, quantity, unit price snapshot). Totals are computed in `sp_confirm_booking` so seats, food and discount are charged atomically. |
| Admin analytics dashboard | Views and queries using aggregates, a CTE and window functions: revenue per theatre, occupancy %, top movies per city, daily revenue running total, coupon usage, food sales. Visible to `admin_role` only. |
| Waitlist | `waitlist` stores users waiting for a sold-out show/tier, ordered by created_at. When a lock expires or a booking is cancelled, a procedure picks the first matching waiting user (ROW_NUMBER / ORDER BY created_at LIMIT 1) and inserts a `notifications` row. A Kafka topic `waitlist.notify` can deliver it by SSE or email. |
| QR e-ticket | Every booking has a unique `ticket_code` (128 random bits, not a time-based UUID). The ticket page renders it as a QR. Admin scan endpoint runs `UPDATE bookings SET checked_in = 1 WHERE ticket_code = ? AND checked_in = 0`; zero rows updated means already used or invalid, so double entry is prevented atomically. |
| Reviews and ratings | `reviews` table in MySQL (replaces the dropped MongoDB idea). A trigger or procedure allows a review only if the user has a confirmed booking for that movie; `v_movie_ratings` aggregates averages. |

---

## 8. SQL objects: views, triggers, procedures, events, query catalog

### Views

- `v_movies_public`: movies safe to show to customers.
- `v_show_availability`: per-show total, available, locked and booked seats (counts the **effective** status, see section 6.2).
- `v_seat_status` **(Added)**: per-seat effective status that treats expired locks as available (section 6.2).
- `v_users_safe` **(Added)**: users without email, phone or password hash, for admin screens (section 4.2).
- `v_theatre_revenue`: revenue per theatre and month (admin only).
- `v_movie_ratings`: average rating and review count per movie.
- `v_user_booking_history`: a customer's bookings with movie, theatre, seats.
- A restricted view that hides sensitive columns (for example emails or payment references) for read-only roles.

### Triggers

- `trg_max_10_seats` (BEFORE INSERT on `booking_seats`): enforces the seat limit with SIGNAL.
- `trg_seat_status_guard` (BEFORE UPDATE on `show_seats`): blocks invalid transitions such as BOOKED back to AVAILABLE outside cancellation.
- `trg_booking_audit` (AFTER UPDATE on `bookings`): writes every status change to `audit_log`.
- `trg_booking_confirmed` (AFTER UPDATE on `bookings`): flips linked seats to BOOKED when status becomes CONFIRMED.
- `trg_cancellation_log` (AFTER INSERT on `cancellations`): audit entry and seat release hook.
- `trg_review_requires_booking` (BEFORE INSERT on `reviews`): only users with a confirmed booking for that movie may review.

```sql
DELIMITER //
CREATE TRIGGER trg_max_10_seats
BEFORE INSERT ON booking_seats
FOR EACH ROW
BEGIN
  DECLARE seat_count INT;
  SELECT COUNT(*) INTO seat_count FROM booking_seats WHERE booking_id = NEW.booking_id;
  IF seat_count >= 10 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'A booking cannot have more than 10 seats';
  END IF;
END//
DELIMITER ;
```

### Stored procedures and functions

- `sp_lock_seats`: lock seats and create the pending booking (transaction, FOR UPDATE).
- `sp_confirm_booking`: apply coupon (with a **savepoint**), add food, confirm payment, mark seats BOOKED.
- `sp_cancel_booking`: compute refund, cancel, free seats, trigger waitlist.
- `sp_release_expired_locks`: called by the event scheduler every minute.
- `sp_generate_shows`: creates the next 7 days of shows and `show_seats` from templates, using a **loop**.
- `sp_daily_revenue_report`: uses a **cursor** to walk theatres and write summary rows (cursors are a classic viva topic).
- `fn_calculate_price` and `fn_refund_amount`: deterministic helper functions.

### Query catalog (Exp 4 and 8)

Each query is tied to a visible feature so we can say where it is used when asked.

| # | Query | Concepts | Used in |
| --- | --- | --- | --- |
| 1 | Movies now showing in a city with their genres | INNER JOIN across 5 tables, GROUP_CONCAT | Home page |
| 2 | Shows of a movie on a date grouped by theatre | JOIN, ORDER BY, date filter | Show picker |
| 3 | Search movies by title, genre, language, rating range | LIKE, IN, BETWEEN, AND/OR | Search and filters |
| 4 | Movies with no shows this week | LEFT JOIN with IS NULL | Admin alerts |
| 5 | Seat availability per show | JOIN, GROUP BY, conditional SUM(CASE ...) | Seat map header |
| 6 | Theatres whose occupancy is above the city average | Subquery in HAVING | Admin dashboard |
| 7 | Customers with more than N bookings | GROUP BY, HAVING | Loyalty / admin |
| 8 | Customers who never booked | NOT EXISTS | Admin |
| 9 | Most expensive booking per user | Correlated subquery | Profile stats |
| 10 | Revenue per theatre per month | Aggregates, DATE_FORMAT | Analytics |
| 11 | Top 5 movies per city by revenue | CTE plus RANK() OVER (PARTITION BY ...) | Analytics |
| 12 | Daily revenue with running total | Window SUM() OVER (ORDER BY ...) | Analytics |
| 13 | Occupancy percentage per show | Aggregate arithmetic | Analytics |
| 14 | Coupon usage report | JOIN, COUNT, GROUP BY | Admin coupons page |
| 15 | Cast members appearing in more than one movie | Self-join / GROUP BY HAVING | Movie page |
| 16 | Overlapping shows on the same screen | Self-join with time overlap | Scheduling validation |
| 17 | Cancellation and refund summary | JOIN, SUM, CASE | Admin reports |
| 18 | Combined timeline of confirmed and cancelled bookings | UNION ALL | Admin activity feed |
| 19 | Food item popularity | JOIN, GROUP BY, ORDER BY | Analytics |
| 20 | Waitlist position for a user | ROW_NUMBER() OVER (PARTITION BY show_id ORDER BY created_at) | Waitlist page |
| 21 | Average rating per movie | Aggregates over reviews | Movie page |
| 22 | Expired locks to release | Date comparison with NOW() | Event / procedure |

---

## 9. Transactions, concurrency and security (Exp 10)

### TCL usage

- `START TRANSACTION`, `COMMIT` and `ROLLBACK` wrap lock, confirm and cancel flows.
- `SAVEPOINT` after seat locking: if the coupon is invalid or exhausted, `ROLLBACK TO SAVEPOINT` keeps the seats locked and only undoes the coupon step.
- Show the effect of `SET TRANSACTION ISOLATION LEVEL` (default REPEATABLE READ) with two MySQL sessions side by side.
- Prepare a short **deadlock demo** and be ready to explain how consistent lock ordering (sort seat ids before locking) avoids it.

### Concurrency demo

A Go test fires 50 goroutines at the same seat in the same show. Expected result: exactly **one** succeeds and 49 receive a seat-unavailable error; the database never shows a double booking. Also demo it manually with two browsers.

### Security checklist

- bcrypt password hashes; no plain-text passwords anywhere.
- JWT RS256 with private key kept server-side; short expiry; hashed refresh tokens.
- **Prepared statements everywhere** to prevent SQL injection (explain with an example in the viva).
- Least-privilege MySQL users via DCL; customers can only execute procedures and read views.
- Role-based route protection in Go middleware as a second layer.
- Simulated payments only; no card data stored.
- `audit_log` filled by triggers for traceability.
- Secrets from environment variables; CORS configured; login rate limiting.

---

## 10. Kafka usage

Kafka adds event-driven behaviour without risking the booking correctness. MySQL stays the source of truth.

| Topic | Produced when | Consumed for |
| --- | --- | --- |
| `seat.events` | Seats locked, released, booked | Feed the SSE hub so seat maps update live |
| `booking.events` | Booking confirmed, cancelled, expired | Confirmation notification, analytics counters |
| `waitlist.notify` | Seats freed for a waiting user | Write `notifications` row and push to the user |

> **Rule:** Never put Kafka in the critical path. If Kafka is down, booking still works; only notifications and live updates are delayed. If time is short, Kafka is the first thing to simplify (the SSE hub can read directly from an in-process channel).

---

## 11. Frontend design (GrabMySeat look)

### Visual language

- Brand red `#F84464`, dark navy header `#333545`, white cards, light grey page background (a BookMyShow-inspired palette).
- **Own branding:** a **GrabMySeat** wordmark in the header, a favicon, and `<title>GrabMySeat</title>`. Do not copy BookMyShow's logo or other brand assets; take inspiration from the layout and colours only.
- Rounded poster cards, rating pill, green showtime chips, sticky price footer on the seat page.
- Responsive layout; mobile-first for the seat map.

(Libraries and techniques for making this look flashy are in section 17.)

### Pages

| Page | Contents |
| --- | --- |
| Home | Hero carousel, city selector, rows such as Recommended Movies and Upcoming, search bar |
| Movie detail | Poster and backdrop, rating, genres, runtime, cast, trailer, reviews, Book Tickets button |
| Show picker | Horizontal date strip, theatres listed with showtime chips, filters by language and time |
| Seat layout | Curved screen indicator, tier-wise rows with prices, colour-coded seats (available, selected, locked, booked), live updates over SSE, 10-seat limit message, sticky total |
| Checkout | Seats, food combos, coupon field, price breakdown, **countdown timer** for the lock, mock payment |
| E-ticket | Movie, show time, theatre, seats, QR code, download |
| My bookings | Upcoming and past bookings, cancel with refund preview, pending booking resume |
| Waitlist / notifications | Waitlist entries with position, notification bell |
| Admin dashboard | Revenue, occupancy, top movies, coupon usage charts; CRUD for movies, theatres, shows, pricing rules, coupons, food; ticket scanner page |

### SQL Inspector (marks booster)

A developer toggle in the UI opens a panel showing the exact SQL (with parameters and execution time) behind each action. In Go, a database wrapper records each query into a ring buffer exposed on a dev-only endpoint. When the teacher asks to see the SQL, one click shows it live. We still keep all SQL in readable files in the repo.

---

## 12. Real movie data and seed data

### TMDB (The Movie Database)

- Free API key from the TMDB account settings page.
- The **now playing** endpoint accepts a region parameter that narrows results to theatrical releases in that country, so `region=IN` gives what is actually in Indian cinemas. The upcoming endpoint works the same way.
- Provides titles, overviews, runtime, genres, ratings, posters, backdrops, cast and trailer links.
- Poster URL pattern: `https://image.tmdb.org/t/p/w500/<poster_path>`; store only `poster_path`.
- Keep the API key on the backend. Include the TMDB attribution line in the footer as their terms ask.

### Import approach

- Write a one-time **Go seed/import script** that fetches now playing and upcoming (`region=IN`) and inserts into `movies`, `genres`, `movie_genres`, `cast_crew`, `movie_cast`.
- The frontend reads from our MySQL database, **never directly from TMDB**, so the project stays database-centric and the SQL stays visible.
- Re-run the script to refresh the catalogue.

### Alternatives

- **OMDb API:** free key with a daily request limit; good for extra metadata.
- **IMDb non-commercial datasets:** bulk TSV files, no posters.
- **MovieLens:** ratings data, useful to seed realistic reviews and a top-rated query.

### What no dataset provides

Theatres, screens, seat layouts and showtimes do not exist in any public movie dataset, so we generate them: about 10-15 theatres across several Mumbai-area localities, each with 2-4 screens and tiered seat layouts, plus `sp_generate_shows` to create the next few days of shows. Also seed demo users (one admin, several customers), coupons, food items, refund policies and pricing rules.

### 12.1 (Added) Keep the seed size demo-friendly

Every show needs one `show_seats` row per seat, so the table grows as theatres x screens x seats x shows per day x days. Sizing examples:

| Scenario | Theatres | Screens | Seats/screen | Shows/day | Days | `show_seats` rows |
| --- | --- | --- | --- | --- | --- | --- |
| Recommended demo | 12 | 3 | 100 | 3 | 7 | about 75,600 |
| Medium | 15 | 3 | 150 | 4 | 7 | about 189,000 |
| Upper bound of the plan | 15 | 4 | 250 | 4 | 7 | about 1,680,000 |

The recommended size still shows realistic `EXPLAIN` differences with and without indexes, but keeps generation and demo queries fast.

- Use 80-120 seats per screen and 3 shows per day.
- Generate 2-3 days up front and let `sp_generate_shows` (run by an event or by hand) top up the rest.
- Generate shows only for movies currently playing, not the whole TMDB import.
- Write `sp_generate_shows` so the seat rows come from one set-based statement per show (`INSERT INTO show_seats ... SELECT ... FROM seats WHERE screen_id = ?`) instead of one INSERT per seat.
- Keep a second, tiny seed profile (2 theatres) for quick tests and the 50-goroutine concurrency demo.

---

## 13. Deliverables, repository layout and report outline

### Repository layout

```
grabmyseat/
  backend/
    cmd/server/            main.go, config, pools (customer + admin)
    internal/auth/         RS256 JWT, bcrypt, middleware
    internal/db/           sqlx wrapper + SQL Inspector hook
    internal/handlers/     movies, shows, seats, bookings, admin
    internal/sse/          live seat hub
    internal/kafka/        producers and consumers
    queries/               *.sql query catalog
  db/
    migrations/            schema, indexes, views, triggers, procedures, events
    seed/                  seed.sql, tmdb import
    security.sql           roles, users, GRANT / REVOKE
  frontend/                React + Vite + Tailwind
  docs/                    ER diagram, report, screenshots
  docker-compose.yml
```

(An expanded layout with Gin routers and frontend folders is in sections 18 and 19.)

### Files the teacher may ask for

- `schema.sql`, `seed.sql`, `queries.sql`, `views.sql`, `triggers.sql`, `procedures.sql`, `security.sql`.
- ER diagram, relational schema, normalisation justification.
- Query catalog with output screenshots.
- Transaction and concurrency test results.

### Report outline

1. Problem statement and requirements
2. ER diagram and relational schema
3. Normalisation
4. DDL and constraints
5. DML and seed data
6. Query catalog (Exp 4 and 8)
7. Views, triggers, procedures, events (Exp 5 and 9)
8. Transactions, isolation, concurrency (Exp 10)
9. Security: DCL, JWT RSA, bcrypt, SQL injection prevention
10. Application screenshots
11. Testing results and conclusion

### Demo script

1. Browse movies (data from TMDB, served from MySQL) and open the SQL Inspector.
2. Lock seats, show the countdown, leave and return to resume the booking.
3. Pay; show the trigger writing to `audit_log` and the QR ticket.
4. Open the same show in a second browser and show the live seat update.
5. Run the 50-goroutine concurrency test.
6. Cancel a booking and show the refund calculation and waitlist notification.
7. Show the admin dashboard queries and a permission-denied error for the customer pool.

---

## 14. Viva preparation

| Likely question | Short answer to prepare |
| --- | --- |
| Why did you choose MySQL and how is it used? | All business data and rules live in MySQL: constraints, views, triggers, procedures, events, roles. |
| Which normal form is your schema in and why? | 3NF / BCNF; explain M:N tables and the deliberate price snapshots. |
| How do you prevent two users booking the same seat? | Transaction with `SELECT ... FOR UPDATE`, plus `UNIQUE(show_id, seat_id)` and status checks. |
| What are ACID properties and where do they matter here? | Booking is atomic across seats, booking, coupon, food and payment; isolation prevents double booking. |
| What isolation level do you use and what are the alternatives? | REPEATABLE READ default in InnoDB; compare READ COMMITTED and SERIALIZABLE; show a two-session demo. |
| What is a deadlock and how do you avoid it? | Circular lock waits; avoid by locking seats in sorted order and keeping transactions short. |
| Difference between DDL, DML, DCL and TCL in your project? | CREATE/ALTER; INSERT/UPDATE/DELETE/SELECT; GRANT/REVOKE for roles; COMMIT/ROLLBACK/SAVEPOINT in flows. |
| Trigger vs stored procedure? | Trigger fires automatically on events (seat limit, audit); procedure is called explicitly (lock, confirm, cancel). |
| Why a view? | Hides complexity and columns, and gives customers a restricted read surface. |
| What is a cursor and where did you use it? | Row-by-row processing in `sp_daily_revenue_report`. |
| How is SQL injection prevented? | Prepared statements with bound parameters; least-privilege DB users. |
| How are passwords and tokens secured? | bcrypt hashes; RS256 JWT signed with a private key, verified with the public key; hashed refresh tokens. |
| How do indexes help? | Show the EXPLAIN before and after on `show_seats (show_id, status)`. |
| Why is Kafka not in the booking path? | To keep correctness inside the DB transaction; Kafka only handles notifications and live updates. |

---

## 15. Execution roadmap

| Phase | Syllabus link | Tasks | Output |
| --- | --- | --- | --- |
| 1 | Exp 7 (CO1) | Requirements, ER diagram, relational schema, normalisation, `schema.sql` with all constraints, indexes, seed data | ER + schema + seed |
| 2 | Exp 8 (CO2) | Write the 22-query catalog; test each on seeded data; map each to a UI feature | `queries.sql` + results |
| 3 | Exp 9 (CO2) | Views, triggers, procedures, functions, cursor procedure, event scheduler, `sp_generate_shows` | `procedures.sql`, `triggers.sql` |
| 4 | Exp 10 (CO4, CO5) | Go API: JWT RS256, bcrypt, two pools, lock/confirm/cancel flow, SSE; DCL scripts; concurrency test; isolation demo | Working backend + `security.sql` |
| 5 | Review | Core frontend (home, movie, show picker, seat map, checkout, ticket); TMDB import; progress report | Project Review demo |
| 6 | Final | Admin dashboard, coupons, food, waitlist, QR scan, Kafka, polish UI, SQL Inspector, final report, viva practice | Demo and Viva-I |

If time runs short, drop in this order: Kafka (use an in-process hub), WebSocket polish, food combos. **Never drop** the seat lock, transactions, triggers, procedures, roles or the query catalog.

---

## 16. Open items

- Confirm the **review and demo dates** and the **team size**, so tasks can be split week by week.
- Decide ORM approach finally: sqlx (simple) or sqlc (generated from SQL files).
- Confirm the MySQL version available for the demo machine (8.0.16 or later is needed for CHECK and roles).
- Finalise proposed numbers: lock duration, tier multipliers, pricing rules, refund bands.
- ~~Choose Gin or Chi for the router.~~ **Decided: Gin.**

---

# NEW ADDITIONS

## 17. Frontend: making it flashy and clean

### Recommended libraries

| Need | Library | Why |
| --- | --- | --- |
| Styling | **Tailwind CSS** | Fast, consistent styling; easy to apply the BookMyShow palette via the config |
| Prebuilt components | **shadcn/ui** or **Material UI** | Polished dialogs, dropdowns, tabs, toasts, date pickers. shadcn/ui pairs naturally with Tailwind and is easier to restyle |
| Animation | **Framer Motion** | Hover effects, page transitions, seat selection pop, countdown pulse |
| Carousels | **Swiper** | Hero banner and poster rows with touch support |
| Seat map | **Build it yourself with CSS grid** | Easy, impressive in a demo, and fully under your control (curved screen, tier rows, colour states) |
| Data fetching | **TanStack Query (React Query)** | Caching, loading and error states, and refetching after mutations |
| Routing | **React Router** | Pages listed in section 11 |
| Charts (admin) | **Recharts** | Revenue, occupancy and top-movie charts |
| QR | **qrcode.react** | Renders `ticket_code` as a QR on the e-ticket page |
| Icons | **lucide-react** | Clean, consistent icon set |
| Toasts | **sonner** or react-hot-toast | Friendly messages like "Seat just taken, pick another" |

### Tailwind theme for the BookMyShow look

```js
// tailwind.config.js
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        brand: "#F84464",
        navy: "#333545",
        page: "#F2F2F2",
        showtime: "#4abd5d",
      },
      fontFamily: { sans: ["Inter", "Roboto", "sans-serif"] },
    },
  },
  plugins: [],
};
```

### Seat map with CSS grid (sketch)

```jsx
// Each row is a grid; seat state decides the colour.
const seatStyle = {
  AVAILABLE: "border-showtime text-showtime hover:bg-showtime hover:text-white",
  SELECTED:  "bg-showtime text-white border-showtime",
  LOCKED:    "bg-amber-200 border-amber-300 cursor-not-allowed",
  BOOKED:    "bg-gray-300 border-gray-300 text-gray-400 cursor-not-allowed",
};

function SeatRow({ row, seats, selected, onToggle }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-6 text-xs text-gray-500">{row}</span>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${seats.length}, 2rem)` }}>
        {seats.map((s) => {
          const state = selected.has(s.show_seat_id) ? "SELECTED" : s.status;
          return (
            <button
              key={s.show_seat_id}
              disabled={s.status !== "AVAILABLE"}
              onClick={() => onToggle(s)}
              className={`h-8 w-8 rounded-md border text-[10px] transition ${seatStyle[state]}`}
            >
              {s.seat_number}
            </button>
          );
        })}
      </div>
    </div>
  );
}
```

Curved screen indicator: a div with `border-t-4 border-brand rounded-[50%/100%_100%_0_0]` above the grid, plus a soft shadow.

### Polish checklist

- Skeleton loaders instead of spinners for movie rows and seat maps.
- Poster cards that lift and zoom slightly on hover (Framer Motion `whileHover`).
- Smooth page transitions with `AnimatePresence`.
- Countdown timer that turns red and pulses in the last minute.
- Sticky bottom bar on the seat page: "Pay Rs. X" button appears when seats are selected.
- Dark navy header with the GrabMySeat wordmark, a search bar and a city selector, like the real site's layout.
- Mobile-first layout; test the seat map at 360px width.
- Always show friendly error messages for backend errors (seat taken, coupon invalid, limit of 10).

---

## 18. Frontend setup tips

### Create the app with Vite (not Create React App)

```bash
npm create vite@latest frontend -- --template react
cd frontend
npm install
npm install react-router-dom @tanstack/react-query framer-motion swiper recharts qrcode.react lucide-react sonner
npm install -D tailwindcss postcss autoprefixer
npx tailwindcss init -p
```

Create React App is outdated; Vite starts instantly and has a better dev experience. (If you choose shadcn/ui, follow its Vite install guide, which also configures Tailwind.)

### Option A: Vite proxy (simplest, no CORS needed in dev)

```js
// vite.config.js
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://localhost:8080", changeOrigin: true },
    },
  },
});
```

The frontend then calls `/api/movies` and Vite forwards it to Gin. Nothing special is needed on the Go side during development.

### Option B: Enable CORS in Gin (`gin-contrib/cors`)

Needed if the browser calls the API directly at `localhost:8080` from `localhost:5173`.

```go
import (
    "time"
    "github.com/gin-contrib/cors"
    "github.com/gin-gonic/gin"
)

r := gin.Default()
r.Use(cors.New(cors.Config{
    AllowOrigins:     []string{"http://localhost:5173"}, // read from env in real use
    AllowMethods:     []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
    AllowHeaders:     []string{"Authorization", "Content-Type"},
    AllowCredentials: true, // needed if the refresh token is an httpOnly cookie
    MaxAge:           12 * time.Hour,
}))
```

Use one option, not both. The proxy is nicer in dev; CORS is required whenever frontend and API run on different origins in a deployed demo.

### API client in React

```js
// src/lib/api.js
const BASE = import.meta.env.VITE_API_BASE ?? "/api";

export async function api(path, { method = "GET", body, token } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    credentials: "include", // sends the refresh cookie
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw Object.assign(new Error(err.error ?? "Request failed"), { status: res.status, code: err.code });
  }
  return res.status === 204 ? null : res.json();
}
```

### Token handling advice

- Keep the **access token in memory** (React state/context), not localStorage, to reduce XSS exposure.
- Store the **refresh token in an httpOnly, SameSite cookie** set by Gin, and call `POST /api/auth/refresh` on page load and on 401.
- Native `EventSource` cannot send an Authorization header. The seat stream is public (it only shows seat statuses), so no token is needed. If you ever need an authenticated stream, use `@microsoft/fetch-event-source`.

### Live seat map in React (SSE)

```js
useEffect(() => {
  const es = new EventSource(`/api/shows/${showId}/seats/stream`);
  es.addEventListener("seat_update", (e) => {
    const changes = JSON.parse(e.data); // [{show_seat_id, status}]
    setSeats((prev) => applyChanges(prev, changes));
  });
  es.onerror = () => { /* EventSource auto-reconnects; optionally refetch seats */ };
  return () => es.close();
}, [showId]);
```

### Environment files

```
# frontend/.env
VITE_API_BASE=/api

# backend/.env  (never commit)
PORT=8080
DB_CUSTOMER_DSN=gms_customer:***@tcp(mysql:3306)/grabmyseat?parseTime=true
DB_ADMIN_DSN=gms_admin:***@tcp(mysql:3306)/grabmyseat?parseTime=true
JWT_PRIVATE_KEY_PATH=./keys/private.pem
JWT_PUBLIC_KEY_PATH=./keys/public.pem
TMDB_API_KEY=***
CORS_ORIGIN=http://localhost:5173
LOCK_MINUTES=10
```

Add `keys/`, `.env` to `.gitignore`.

### Suggested frontend folder structure

```
frontend/src/
  main.jsx, App.jsx, routes.jsx
  lib/            api.js, auth.jsx (context), format.js
  hooks/          useMovies.js, useShows.js, useSeats.js (SSE), useCountdown.js
  components/
    layout/       Header.jsx, Footer.jsx, CitySelector.jsx
    movies/       MovieCard.jsx, MovieRow.jsx, HeroCarousel.jsx
    shows/        DateStrip.jsx, TheatreShowList.jsx, ShowtimeChip.jsx
    seats/        SeatMap.jsx, SeatRow.jsx, ScreenCurve.jsx, Legend.jsx
    checkout/     PriceBreakdown.jsx, CouponInput.jsx, FoodPicker.jsx, Countdown.jsx
    ticket/       TicketCard.jsx (QR)
    admin/        StatCard.jsx, RevenueChart.jsx, CrudTable.jsx, Scanner.jsx
    dev/          SqlInspector.jsx
  pages/
    Home.jsx, MovieDetail.jsx, ShowPicker.jsx, SeatLayout.jsx, Checkout.jsx,
    Ticket.jsx, MyBookings.jsx, Notifications.jsx, Login.jsx, Register.jsx,
    admin/ Dashboard.jsx, Movies.jsx, Theatres.jsx, Shows.jsx, Pricing.jsx,
           Coupons.jsx, Food.jsx, Scan.jsx
```

---

## 19. Gin backend structure and code skeletons

### Expanded backend layout

```
backend/
  cmd/server/main.go             wire config, pools, router, SSE hub, Kafka
  internal/
    config/                      env loading
    db/                          pools.go (customer + admin), inspector.go (ring buffer)
    auth/                        jwt.go (RS256), password.go (bcrypt), middleware.go
    middleware/                  cors.go, ratelimit.go, logger.go, recover.go
    handlers/                    auth.go, movies.go, shows.go, seats.go,
                                 bookings.go, food.go, coupons.go, waitlist.go,
                                 reviews.go, notifications.go, admin/*.go
    repo/                        one file per area; each function runs SQL from queries/
    sse/                         hub.go
    kafka/                       producer.go, consumer.go
    dberr/                       maps MySQL errors to HTTP errors
  queries/                       *.sql (embedded with go:embed)
  tests/                         concurrency_test.go, isolation_demo.sql
```

### Router skeleton

```go
func NewRouter(d *Deps) *gin.Engine {
    r := gin.New()
    r.Use(gin.Recovery(), middleware.Logger(), middleware.CORS(d.Cfg))

    api := r.Group("/api")

    // Public
    api.POST("/auth/register", d.Auth.Register)
    api.POST("/auth/login", middleware.RateLimit(5, time.Minute), d.Auth.Login)
    api.POST("/auth/refresh", d.Auth.Refresh)
    api.POST("/auth/logout", d.Auth.Logout)

    api.GET("/cities", d.Catalog.Cities)
    api.GET("/movies", d.Movies.List)
    api.GET("/movies/:id", d.Movies.Detail)
    api.GET("/movies/:id/shows", d.Shows.ForMovie)
    api.GET("/shows/:id/seats", d.Seats.List)
    api.GET("/shows/:id/seats/stream", d.Seats.Stream) // SSE
    api.GET("/food", d.Food.List)

    // Any logged-in user
    authed := api.Group("", d.Auth.RequireAuth()) // verifies RS256, sets user_id + role in context
    authed.GET("/me", d.Auth.Me)
    authed.POST("/shows/:id/lock", d.Bookings.Lock)
    authed.GET("/bookings/pending", d.Bookings.Pending)
    authed.POST("/bookings/:id/confirm", d.Bookings.Confirm)
    authed.POST("/bookings/:id/cancel", d.Bookings.Cancel)
    authed.GET("/bookings", d.Bookings.History)
    authed.GET("/bookings/:id", d.Bookings.Detail)
    authed.GET("/bookings/:id/refund-preview", d.Bookings.RefundPreview)
    authed.POST("/coupons/validate", d.Coupons.Validate)
    authed.POST("/shows/:id/waitlist", d.Waitlist.Join)
    authed.GET("/waitlist", d.Waitlist.Mine)
    authed.GET("/notifications", d.Notifications.List)
    authed.PATCH("/notifications/:id/read", d.Notifications.MarkRead)
    authed.POST("/movies/:id/reviews", d.Reviews.Create)

    // Admin only (second layer on top of DCL)
    admin := api.Group("/admin", d.Auth.RequireAuth(), d.Auth.RequireRole("ADMIN"))
    // ... see section 20
    return r
}
```

### Choosing the DB pool from the role

```go
func (d *Deps) PoolFor(c *gin.Context) *sqlx.DB {
    if c.GetString("role") == "ADMIN" {
        return d.AdminDB
    }
    return d.CustomerDB
}
```

### Lock handler (calls the stored procedure inside a transaction)

```go
func (h *Bookings) Lock(c *gin.Context) {
    var req struct {
        SeatIDs []int `json:"seat_ids" binding:"required,min=1,max=10"`
    }
    if err := c.ShouldBindJSON(&req); err != nil {
        c.JSON(400, gin.H{"error": "invalid request", "code": "BAD_REQUEST"})
        return
    }
    showID, _ := strconv.Atoi(c.Param("id"))
    userID := c.GetInt("user_id")

    sort.Ints(req.SeatIDs) // consistent lock order avoids deadlocks

    db := h.PoolFor(c)
    var bookingID int64
    var lockedUntil time.Time
    // sp_lock_seats returns a one-row result; prepared statement, bound params; seat ids go in as a JSON array (section 23.4)
    err := db.QueryRowxContext(c, "CALL sp_lock_seats(?, ?, ?)", userID, showID, seatIDsJSON(req.SeatIDs)).
        Scan(&bookingID, &lockedUntil)
    if err != nil {
        status, code, msg := dberr.Map(err) // 1062/45000/etc. -> 409 SEAT_UNAVAILABLE, 400 LIMIT_EXCEEDED
        c.JSON(status, gin.H{"error": msg, "code": code})
        return
    }
    h.SSE.Publish(showID, "seat_update", seatChanges(req.SeatIDs, "LOCKED")) // after commit
    c.JSON(201, gin.H{"booking_id": bookingID, "locked_until": lockedUntil})
}
```

### SSE endpoint with Gin

```go
func (h *Seats) Stream(c *gin.Context) {
    showID, _ := strconv.Atoi(c.Param("id"))
    ch := h.Hub.Subscribe(showID)
    defer h.Hub.Unsubscribe(showID, ch)

    c.Writer.Header().Set("Content-Type", "text/event-stream")
    c.Writer.Header().Set("Cache-Control", "no-cache")
    c.Writer.Header().Set("Connection", "keep-alive")

    keepalive := time.NewTicker(25 * time.Second)
    defer keepalive.Stop()

    c.Stream(func(w io.Writer) bool {
        select {
        case msg := <-ch:
            c.SSEvent("seat_update", msg)
            return true
        case <-keepalive.C:
            fmt.Fprint(w, ": ping\n\n")
            return true
        case <-c.Request.Context().Done():
            return false
        }
    })
}
```

### Error mapping (MySQL to HTTP)

| MySQL signal | Meaning | HTTP | `code` |
| --- | --- | --- | --- |
| SQLSTATE 45000 (max seats) | Trigger rejected 11th seat | 400 | `SEAT_LIMIT` |
| SQLSTATE 45000 (seat taken) | Procedure found seat not available | 409 | `SEAT_UNAVAILABLE` |
| 1062 | Duplicate key (e.g. coupon reuse, duplicate email) | 409 | `DUPLICATE` |
| 1142 / 1044 | Permission denied (DCL) | 403 | `FORBIDDEN` |
| 1213 | Deadlock | 503 | `RETRY` (retry once automatically) |
| 3819 | CHECK constraint violated | 400 | `INVALID_VALUE` |

### Standard response and error shape

```json
{ "error": "Seat A5 was just taken", "code": "SEAT_UNAVAILABLE", "details": { "seat_ids": [105] } }
```

---

## 20. Full API design

Base path: `/api`. Auth column: **P** = public, **U** = any logged-in user, **A** = admin only. The "SQL used" column ties each endpoint to the schema and the query catalog (section 8).

### Auth

| Method | Path | Auth | Purpose | SQL used |
| --- | --- | --- | --- | --- |
| POST | `/auth/register` | P | Create customer account (bcrypt hash) | INSERT into `users` (via `sp_register_user`) |
| POST | `/auth/login` | P | Verify password, return access token, set refresh cookie | `CALL sp_get_user_for_login`, then `CALL sp_store_refresh_token` (section 4.1) |
| POST | `/auth/refresh` | P (cookie) | Rotate refresh token, issue new access token | `CALL sp_get_refresh_token`, `sp_revoke_refresh_token`, `sp_store_refresh_token` |
| POST | `/auth/logout` | U | Revoke refresh token | `CALL sp_revoke_refresh_token` |
| GET | `/me` | U | Current user profile | SELECT `users` (non-sensitive columns) |

### Catalogue (public)

| Method | Path | Purpose | SQL used |
| --- | --- | --- | --- |
| GET | `/cities` | City selector | SELECT `cities` |
| GET | `/movies?city=&q=&genre=&language=&min_rating=&max_rating=&status=` | Home rows, search, filters | Q1, Q3 on `v_movies_public` (LIKE, IN, BETWEEN) |
| GET | `/movies/:id` | Movie detail with genres, languages, cast, avg rating | JOINs on genre/cast tables, Q15, Q21 (`v_movie_ratings`) |
| GET | `/movies/:id/shows?city=&date=&language=` | Show picker grouped by theatre | Q2 |
| GET | `/shows/:id` | Single show header (movie, theatre, screen, time, availability) | `v_show_availability`, Q5 |
| GET | `/shows/:id/seats` | Seat grid with status and price per seat | SELECT `show_seats` JOIN `seats` JOIN `seat_tiers` (uses index `show_id, status`) |
| GET | `/shows/:id/seats/stream` | SSE live seat updates | Reads from SSE hub (fed by commits or Kafka `seat.events`) |
| GET | `/movies/:id/reviews` | Reviews list | SELECT `reviews` JOIN `users` (name only) |
| GET | `/food` | Food combos | SELECT `food_items` WHERE available |

### Booking flow (customer)

| Method | Path | Auth | Purpose | SQL used |
| --- | --- | --- | --- | --- |
| POST | `/shows/:id/lock` | U | Lock seats and create PENDING booking. Body: `{seat_ids: []}` | `CALL sp_lock_seats` (TCL, FOR UPDATE) |
| GET | `/bookings/pending` | U | Resume a pending booking and remaining lock time | SELECT bookings WHERE status='PENDING' AND locked_until > NOW() |
| POST | `/bookings/:id/food` | U | Add or update food lines on a pending booking | INSERT/UPDATE `booking_food` (snapshot price) |
| POST | `/coupons/validate` | U | Preview a coupon discount (no redemption yet) | SELECT `coupons` + checks |
| POST | `/bookings/:id/confirm` | U | Mock payment then confirm. Body: `{coupon_code?, method}` | `CALL sp_confirm_booking` (SAVEPOINT for coupon) |
| GET | `/bookings` | U | History: upcoming and past | `v_user_booking_history`, Q9 |
| GET | `/bookings/:id` | U | Booking detail and e-ticket data (`ticket_code`) | JOINs across bookings, seats, shows, theatres |
| GET | `/bookings/:id/refund-preview` | U | Show refund amount before cancelling | `SELECT fn_refund_amount(?)` |
| POST | `/bookings/:id/cancel` | U | Cancel with refund | `CALL sp_cancel_booking` |
| DELETE | `/bookings/:id/lock` | U | Release my pending lock early (user backed out) | UPDATE seats to AVAILABLE, booking to EXPIRED (procedure) |

### Waitlist, notifications, reviews (customer)

| Method | Path | Auth | Purpose | SQL used |
| --- | --- | --- | --- | --- |
| POST | `/shows/:id/waitlist` | U | Join waitlist for a sold-out show. Body: `{seats_wanted, tier_id}` | INSERT `waitlist` |
| GET | `/waitlist` | U | My waitlist entries with position | Q20 (ROW_NUMBER) |
| DELETE | `/waitlist/:id` | U | Leave waitlist | UPDATE/DELETE `waitlist` |
| GET | `/notifications` | U | Notification bell | SELECT `notifications` |
| PATCH | `/notifications/:id/read` | U | Mark as read | UPDATE `notifications` |
| POST | `/movies/:id/reviews` | U | Add review (needs a confirmed booking) | INSERT `reviews` (trigger `trg_review_requires_booking`) |

### Admin (`/api/admin/...`, role ADMIN)

| Method | Path | Purpose | SQL used |
| --- | --- | --- | --- |
| GET/POST/PUT/DELETE | `/admin/movies` (`/:id`) | Movie CRUD | DML on `movies` (+ link tables) |
| POST | `/admin/movies/import-tmdb` | Re-run TMDB import (optional, or run the CLI script) | INSERT ... ON DUPLICATE KEY UPDATE |
| GET/POST/PUT/DELETE | `/admin/theatres`, `/admin/screens`, `/admin/seats` | Theatre, screen and seat layout CRUD | DML |
| GET/POST/PUT/DELETE | `/admin/shows` | Show CRUD with overlap check | Q16 (overlap self-join) before insert |
| POST | `/admin/shows/generate` | Generate next 7 days of shows | `CALL sp_generate_shows` (loop) |
| GET/PUT | `/admin/pricing-rules`, `/admin/seat-tiers`, `/admin/refund-policies` | Edit multipliers and refund bands | DML |
| GET/POST/PUT/DELETE | `/admin/coupons` | Coupon CRUD | DML |
| GET/POST/PUT/DELETE | `/admin/food` | Food item CRUD | DML |
| POST | `/admin/scan` | Scan a QR: body `{ticket_code}` | `UPDATE bookings SET checked_in=1 WHERE ticket_code=? AND checked_in=0` |
| GET | `/admin/analytics/revenue` | Revenue per theatre per month | Q10, `v_theatre_revenue` |
| GET | `/admin/analytics/top-movies` | Top 5 per city | Q11 (CTE + RANK) |
| GET | `/admin/analytics/daily-revenue` | Daily revenue with running total | Q12 (window) |
| GET | `/admin/analytics/occupancy` | Occupancy per show and above-average theatres | Q6, Q13 |
| GET | `/admin/analytics/coupons` | Coupon usage | Q14 |
| GET | `/admin/analytics/food` | Food popularity | Q19 |
| GET | `/admin/analytics/refunds` | Cancellation and refund summary | Q17 |
| GET | `/admin/activity` | Combined booking timeline | Q18 (UNION ALL) |
| GET | `/admin/alerts/no-shows` | Movies with no shows this week | Q4 |
| GET | `/admin/customers/inactive` | Customers who never booked | Q8 |
| GET | `/admin/audit-log` | Browse `audit_log` (shows trigger output in the demo) | SELECT `audit_log` |
| POST | `/admin/reports/daily-revenue` | Run cursor procedure | `CALL sp_daily_revenue_report` |

### Dev-only endpoints (disable in production)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/dev/sql-log?limit=50` | Returns the SQL Inspector ring buffer: `{ts, sql, params, duration_ms, endpoint}` |
| POST | `/dev/concurrency-test` | Optional: fire N parallel lock attempts on one seat and return the result summary |
| GET | `/dev/grants` | Optional: shows `SHOW GRANTS` for both DB users (viva demo) |

### Example payloads

```http
POST /api/shows/42/lock
Authorization: Bearer <access>
{ "seat_ids": [301, 302, 303] }

201 Created
{ "booking_id": 981, "locked_until": "2026-10-04T18:42:10Z", "total_amount": 840.00 }

409 Conflict
{ "error": "Seat A5 was just taken", "code": "SEAT_UNAVAILABLE", "details": { "seat_ids": [302] } }
```

```http
POST /api/bookings/981/confirm
{ "coupon_code": "FIRST100", "method": "MOCK_UPI" }

200 OK
{ "booking_id": 981, "status": "CONFIRMED", "ticket_code": "8f0c...e1", "total_paid": 740.00 }

200 OK (coupon failed, seats still held thanks to SAVEPOINT)
{ "booking_id": 981, "status": "PENDING", "coupon_error": "COUPON_EXHAUSTED" }
```

### API conventions

- JSON in and out, errors in the standard shape from section 19.
- Pagination for lists: `?page=1&page_size=20`.
- Dates in ISO 8601 (UTC in transit, shown in IST on the frontend).
- All DB access with bound parameters; never string-concatenate SQL.
- Idempotency: `confirm` and `cancel` must be safe to call twice (second call returns the current state, not an error that confuses the UI).
- Optional: prefix with `/api/v1` so future changes do not break the frontend.

---

## 21. Page-to-API-to-SQL map, and gaps to fix

### Page map

| Page (route) | API calls | SQL / DB objects behind it | Syllabus link |
| --- | --- | --- | --- |
| Home (`/`) | `GET /cities`, `GET /movies?city=` | Q1, `v_movies_public` | Exp 3, 4, 5 |
| Search and filters (`/search`) | `GET /movies?q=&genre=&language=&min_rating=` | Q3 (LIKE, IN, BETWEEN) | Exp 3 |
| Movie detail (`/movie/:id`) | `GET /movies/:id`, `GET /movies/:id/reviews` | Joins, Q15, Q21, `v_movie_ratings` | Exp 4, 5 |
| Show picker (`/movie/:id/shows`) | `GET /movies/:id/shows?date=` | Q2 | Exp 4 |
| Seat layout (`/show/:id/seats`) | `GET /shows/:id`, `GET /shows/:id/seats`, SSE stream, `POST /shows/:id/lock` | `v_show_availability`, Q5, `sp_lock_seats`, `trg_max_10_seats` | Exp 5, 9, 10 |
| Checkout (`/checkout/:bookingId`) | `GET /bookings/:id`, `GET /food`, `POST /bookings/:id/food`, `POST /coupons/validate`, `POST /bookings/:id/confirm` | `sp_confirm_booking`, SAVEPOINT, `fn_calculate_price`, coupon `FOR UPDATE` | Exp 9, 10 |
| E-ticket (`/ticket/:bookingId`) | `GET /bookings/:id` | `ticket_code` (random), `trg_booking_audit` | Exp 2, 5 |
| My bookings (`/bookings`) | `GET /bookings`, `GET /bookings/pending`, `GET /bookings/:id/refund-preview`, `POST /bookings/:id/cancel` | `v_user_booking_history`, `fn_refund_amount`, `sp_cancel_booking` | Exp 5, 9, 10 |
| Waitlist (`/waitlist`) | `GET /waitlist`, `POST /shows/:id/waitlist`, `DELETE /waitlist/:id` | Q20 (ROW_NUMBER), `waitlist` | Exp 4 |
| Notifications (bell) | `GET /notifications`, `PATCH /notifications/:id/read` | `notifications` (filled by procedures / Kafka) | Exp 2 |
| Login / Register | `POST /auth/login`, `POST /auth/register` | bcrypt, RS256, `refresh_tokens` | Exp 10 |
| Admin dashboard (`/admin`) | `/admin/analytics/*` | Q6, Q10-Q14, Q17, Q19, CTE, window functions | Exp 4, 8 |
| Admin CRUD pages | `/admin/movies`, `/theatres`, `/shows`, `/pricing-rules`, `/coupons`, `/food` | DML, Q16 overlap check, `sp_generate_shows` | Exp 2, 9 |
| Admin scanner (`/admin/scan`) | `POST /admin/scan` | Atomic `UPDATE ... checked_in = 0` | Exp 2, 10 |
| Admin audit (`/admin/audit`) | `GET /admin/audit-log`, `GET /admin/activity` | `audit_log`, Q18 (UNION ALL) | Exp 5 |
| SQL Inspector (dev panel) | `GET /dev/sql-log` | Ring buffer in the Go DB wrapper | Viva demo |

### Gaps in the original plan, and how to fix them

These are small things that would otherwise surface as bugs or viva questions.

1. **Login and register need DB access before a role is known.** *(Now integrated in section 4.1.)* The customer role cannot read `users` directly. Add `SQL SECURITY DEFINER` procedures `sp_register_user` and `sp_get_user_for_login(email)` (returns `user_id`, `password_hash`, `role`) and `sp_store_refresh_token` / `sp_rotate_refresh_token`, and grant EXECUTE on them to `customer_role`. Admin login uses the same procedure, then the pool is chosen from the returned role.
2. **Admin grants are only partially listed.** *(Now integrated in section 4.2.)* Section 4 grants DML on `movies`, `shows`, `coupons`. The admin API also needs DML on `theatres`, `screens`, `seats`, `seat_tiers`, `pricing_rules`, `refund_policies`, `food_items`, genre/language/cast tables, plus SELECT on `audit_log` and the analytics views, and EXECUTE on `sp_generate_shows` and `sp_daily_revenue_report`. Put the complete list in `security.sql`.
3. **Customer views must not leak other users' data.** `v_user_booking_history` exposes all users unless filtered. Either always add `WHERE user_id = ?` in the query (explain this in the viva), or wrap it in a procedure `sp_user_bookings(user_id)`. The procedure is the safer demo answer.
4. **Waitlist, notifications, review procedures are missing from the list.** Add `sp_join_waitlist`, `sp_leave_waitlist`, `sp_add_review`, `sp_mark_notification_read`, `sp_add_food_to_booking`, `sp_release_my_lock`, and grant EXECUTE to `customer_role`.
5. **Mock payment step.** `payments` has INITIATED / SUCCESS / FAILED / REFUNDED. Make `POST /bookings/:id/confirm` do: insert payment INITIATED, call the mock gateway (random or toggle-based success), then `sp_confirm_booking` on success or mark FAILED and keep the lock until expiry so the user can retry.
6. **Timezone.** Store `DATETIME` in IST consistently (or UTC with conversion) and set the MySQL session time zone. A mismatch between Go `time.Now()` and MySQL `NOW()` breaks lock expiry. Prefer using `NOW()` only inside SQL for lock decisions and returning `locked_until` to the client.
7. **Event scheduler in Docker.** *(Now integrated in section 6.1.)* `SET GLOBAL event_scheduler = ON` does not survive a restart. Add `--event-scheduler=ON` to the MySQL command in `docker-compose.yml`.
8. **Lock-expiry correctness on the read path.** *(Now integrated in section 6.2.)* The seat list query must treat `LOCKED` with `locked_until < NOW()` as AVAILABLE, otherwise users see ghost-locked seats between event runs. Use a CASE expression or the `v_seat_status` view.
9. **Pending booking per user per show.** Decide the rule: one active PENDING booking per user (simplest). Enforce it in `sp_lock_seats` so "resume booking" is unambiguous.
10. **Seed data volume.** *(Now integrated in section 12.1.)* `show_seats` grows as theatres x screens x seats x shows per day x days. A medium setup (15 theatres, 3 screens, 150 seats, 4 shows, 7 days) is about 189,000 rows, and only the upper bound of the plan (4 screens, 250 seats) passes a million. Keep the demo at roughly 75,000 rows: 80-120 seats per screen, 3 shows a day, and generate a few days at a time.
11. **Frontend guard rails.** Disable seat buttons that are not AVAILABLE, cap selection at 10 client-side, and handle `409 SEAT_UNAVAILABLE` by refreshing the seat map and showing a toast.
12. **Testing.** Besides the 50-goroutine test, add a small Postman or `.http` collection for every endpoint in section 20, which doubles as evidence for the report.

### Suggested adjustments to the roadmap

| Phase | Add these frontend and API tasks |
| --- | --- |
| 4 | Set up Gin router, JWT middleware, error mapper, SSE hub, Vite proxy; write the `.http` collection as endpoints appear |
| 5 | Build Tailwind theme, `api.js`, auth context, Home, MovieDetail, ShowPicker, SeatLayout (CSS grid), Checkout, Ticket |
| 6 | Admin pages with Recharts, SQL Inspector panel, Framer Motion polish, Swiper hero carousel, skeleton loaders, mobile pass |

---

## 22. More features and ideas (prioritised)

### 22.1 Factors worth designing for

Beyond "does the booking work", a strong DBMS project is judged on these:

- **Correctness under concurrency:** no double booking, no lost coupon uses, no negative inventory, even with retries and double clicks.
- **Integrity enforced by the database, not only by Go:** overlapping shows, invalid status jumps, tampering with history. If someone bypasses the API, MySQL still says no.
- **Least privilege and tamper evidence:** every role can do only its job, and history (audit, payments) cannot be rewritten.
- **Failure behaviour:** what happens when payment fails, Kafka is down, MySQL restarts, the lock expires mid-payment, or the user double-clicks.
- **Recoverability:** backups that have actually been restored once.
- **Privacy:** store only the personal data you need; be able to anonymise a user.
- **Explainability:** every table, trigger and query can be pointed at and justified in the viva.
- **Demo reliability:** a known-good dataset, a reset script, a fallback if Wi-Fi or Docker misbehaves.
- **Scope:** the plan is already large. Section 25 sorts everything into Must / Should / Could so nothing critical gets squeezed out.

### 22.2 Idea list

Effort: S = under half a day, M = about a day, L = multiple days. Tier is explained in section 25.

| # | Idea | What it adds | DBMS concept shown | Effort | Tier |
| --- | --- | --- | --- | --- | --- |
| 1 | DB-level show overlap prevention | Two shows can never overlap on one screen, even through direct SQL | Generated column, trigger, SIGNAL | S | Must |
| 2 | Integrity checker procedure | Proves the data is consistent after the concurrency test | Anti-joins, aggregates | S | Must |
| 3 | Append-only `audit_log` | History cannot be edited or deleted | Triggers + DCL | S | Must |
| 4 | Idempotency keys | Double clicks and retries never double-charge or double-book | UNIQUE keys, transactions | M | Must |
| 5 | Backup and point-in-time recovery demo | Covers the recovery topic of DBMS | mysqldump, binary logs | S | Must |
| 6 | Mass show cancellation (`sp_cancel_show`) | One transaction refunds every booking, frees seats and notifies users | TCL, loops/cursor, atomicity | M | Should |
| 7 | Seat blocking (`BLOCKED` status) | Admin can disable broken seats | ENUM, status guard trigger | S | Should |
| 8 | Soft delete (`is_active`) | Keeps history valid instead of cascading deletes | FK strategy, views | S | Should |
| 9 | Full-text movie search | Fast, ranked search over title and overview | FULLTEXT, MATCH AGAINST | S | Should |
| 10 | Account deletion with anonymisation | Privacy without breaking accounting records | Procedures, FK design | S | Should |
| 11 | Password reset and device (session) list | Practical account security | Token tables, hashing | M | Should |
| 12 | Loyalty points ledger | Points earned on confirm, reversed on cancel | Append-only ledger, triggers, SUM | M | Could |
| 13 | "People also booked" recommendations | A real feature built from a multi-way self-join | Joins, GROUP BY | S | Could |
| 14 | Demand-based surge pricing | Price rises on available seats as occupancy grows | Functions, events, UPDATE | M | Could |
| 15 | Summary tables refreshed by an event | Fast dashboard; emulates materialised views | Events, `ON DUPLICATE KEY UPDATE` | M | Could |
| 16 | Archive or purge past show seats | Keeps `show_seats` small | Events, batched DELETE | S | Could |
| 17 | Show reminder notifications | Notification 2 hours before show | Events, notifications | S | Could |
| 18 | Convenience fee and tax lines in the price | More realistic price breakdown | Functions, price snapshots | S | Could |
| 19 | Admin TOTP two-factor login | Strong admin protection | Auth | M | Could |
| 20 | HMAC-signed mock payment callback | Shows payment result integrity | Hashing | S | Could |
| 21 | Hash-chained audit log | Tamper-evident history | Hashing, triggers | M | Could |

### 22.3 Details for the high-value ideas

**1. Overlapping shows blocked in the database.** `UNIQUE(screen_id, show_datetime)` only stops two shows starting at the same minute. Store the movie duration on the show and add a generated end time, then reject overlaps with a trigger:

```sql
ALTER TABLE shows
  ADD COLUMN duration_min INT NOT NULL DEFAULT 150,   -- runtime + cleaning buffer, copied from the movie
  ADD COLUMN status ENUM('SCHEDULED','CANCELLED') NOT NULL DEFAULT 'SCHEDULED',
  ADD COLUMN end_datetime DATETIME
      GENERATED ALWAYS AS (show_datetime + INTERVAL duration_min MINUTE) STORED;

DELIMITER //
CREATE TRIGGER trg_show_no_overlap
BEFORE INSERT ON shows
FOR EACH ROW
BEGIN
  DECLARE v_screen INT;
  DECLARE v_end DATETIME;
  SET v_end = NEW.show_datetime + INTERVAL NEW.duration_min MINUTE;

  -- serialise concurrent inserts for the same screen
  SELECT screen_id INTO v_screen FROM screens WHERE screen_id = NEW.screen_id FOR UPDATE;

  IF EXISTS (SELECT 1 FROM shows s
              WHERE s.screen_id = NEW.screen_id
                AND s.status = 'SCHEDULED'
                AND NEW.show_datetime < s.end_datetime
                AND v_end > s.show_datetime) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Show overlaps another show on this screen';
  END IF;
END//
DELIMITER ;
```

Add the same check to a BEFORE UPDATE trigger. Query Q16 in the catalog stays as the "report" version of the same rule.

**2. Integrity checker.** A procedure `sp_check_integrity()` that returns one row per violated rule; it should return zero rows after every demo and after the 50-goroutine test.

```sql
-- BOOKED seat that belongs to no confirmed booking
SELECT ss.show_seat_id, 'BOOKED_WITHOUT_BOOKING' AS problem
  FROM show_seats ss
  LEFT JOIN booking_seats bs ON bs.show_seat_id = ss.show_seat_id
  LEFT JOIN bookings b       ON b.booking_id = bs.booking_id AND b.status = 'CONFIRMED'
 WHERE ss.status = 'BOOKED' AND b.booking_id IS NULL

UNION ALL
-- confirmed booking that has no seats
SELECT b.booking_id, 'CONFIRMED_WITHOUT_SEATS'
  FROM bookings b
  LEFT JOIN booking_seats bs ON bs.booking_id = b.booking_id
 WHERE b.status = 'CONFIRMED' AND bs.booking_id IS NULL

UNION ALL
-- booking with more than 10 seats (the trigger should make this impossible)
SELECT booking_id, 'MORE_THAN_10_SEATS'
  FROM booking_seats
 GROUP BY booking_id
HAVING COUNT(*) > 10

UNION ALL
-- coupon counter out of sync with redemptions
SELECT c.coupon_id, 'COUPON_COUNT_MISMATCH'
  FROM coupons c
 WHERE c.used_count <> (SELECT COUNT(*) FROM coupon_redemptions r WHERE r.coupon_id = c.coupon_id)

UNION ALL
-- LOCKED seat with no lock owner or expiry
SELECT show_seat_id, 'LOCK_WITHOUT_OWNER'
  FROM show_seats WHERE status = 'LOCKED' AND (locked_by IS NULL OR locked_until IS NULL);
```

Add more rules as you find them (for example a total-amount check once your seats + food - discount formula is final). Expose it at `GET /api/admin/integrity`.

**3. Append-only audit log.** Nobody, not even admin, should edit history:

```sql
CREATE TRIGGER trg_audit_no_update BEFORE UPDATE ON audit_log
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_log is append-only';

CREATE TRIGGER trg_audit_no_delete BEFORE DELETE ON audit_log
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_log is append-only';
```

Admin has SELECT only (section 4.2). Apply the same idea to `payments` and `cancellations` (no DELETE for anyone). Stretch: add `prev_hash` and `row_hash` columns where each row hashes the previous row's hash plus its own content, so any edit breaks the chain.

**4. Idempotency keys.** The browser generates `crypto.randomUUID()` per action and sends it as an `Idempotency-Key` header on lock, confirm and cancel. The server stores the first response and replays it for repeats.

```sql
CREATE TABLE idempotency_keys (
  user_id          INT          NOT NULL,
  endpoint         VARCHAR(60)  NOT NULL,
  idem_key         CHAR(36)     NOT NULL,
  request_hash     CHAR(64)     NOT NULL,   -- SHA-256 of the body; same key + different body = 422
  response_status  SMALLINT     NULL,
  response_body    JSON         NULL,
  created_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, endpoint, idem_key),
  CONSTRAINT fk_idem_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);
```

Insert the key first (the primary key makes concurrent duplicates fail), run the action, then store the response. Purge keys older than 24 hours with an event.

**5. Backup and recovery.** See section 24.1.

**6. Mass show cancellation.** `sp_cancel_show(show_id, reason)` in a single transaction: mark the show CANCELLED, loop over its CONFIRMED and PENDING bookings, refund 100% regardless of the refund bands, insert `cancellations` and `payments` refund rows, free the seats, insert a notification per user, and write audit rows through the existing triggers. If any step fails, `ROLLBACK` leaves everything untouched. This is the best "atomicity" demo after the seat lock.

**7. Seat blocking.** Add `'BLOCKED'` to the `show_seats.status` enum. Admin can block a seat for a show; `v_seat_status` passes it through; `trg_seat_status_guard` only allows BLOCKED to and from AVAILABLE.

**8. Soft delete.** Add `is_active TINYINT(1) NOT NULL DEFAULT 1` to `movies`, `theatres`, `coupons`, `food_items`. Admin "delete" sets it to 0; public views filter on `is_active = 1`. Foreign keys from bookings and shows stay `RESTRICT`, so history is never orphaned. Hard `DELETE` is revoked from admin on these tables (the earlier REVOKE demo then makes even more sense).

**9. Full-text search.**

```sql
ALTER TABLE movies ADD FULLTEXT KEY ft_movies (title, overview);

SELECT movie_id, title, MATCH(title, overview) AGAINST (? IN NATURAL LANGUAGE MODE) AS score
  FROM v_movies_public
 WHERE MATCH(title, overview) AGAINST (? IN NATURAL LANGUAGE MODE)
 ORDER BY score DESC
 LIMIT 20;
```

Keep the `LIKE` query for short terms (InnoDB ignores very short words and stopwords) and show both in the query catalog.

**10. Account deletion with anonymisation.** `sp_delete_account(user_id)` blanks the personal fields but keeps the row so bookings and payments stay valid:

```sql
UPDATE users
   SET name = 'Deleted user',
       email = CONCAT('deleted+', user_id, '@invalid.local'),
       phone = NULL,
       password_hash = SHA2(RANDOM_BYTES(32), 256)   -- random, so the old password can never match
 WHERE user_id = ?;
UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?;
```

**12. Loyalty ledger.** Use an append-only ledger instead of a mutable balance column:

```sql
CREATE TABLE loyalty_ledger (
  entry_id    BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  booking_id  INT NULL,
  points      INT NOT NULL,                          -- positive = earn, negative = redeem or reverse
  reason      ENUM('EARN','REDEEM','REVERSE','EXPIRE') NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_user (user_id, created_at),
  CONSTRAINT fk_ll_user FOREIGN KEY (user_id) REFERENCES users(user_id)
);
-- balance = SELECT COALESCE(SUM(points),0) FROM loyalty_ledger WHERE user_id = ?
```

Earn 1 point per Rs. 10 on confirm (inside `sp_confirm_booking`); insert a negative REVERSE row on cancel.

**13. Recommendations query.**

```sql
SELECT m2.movie_id, m2.title, COUNT(DISTINCT b2.user_id) AS fans_in_common
  FROM bookings b1
  JOIN shows s1   ON s1.show_id = b1.show_id AND s1.movie_id = ?
  JOIN bookings b2 ON b2.user_id = b1.user_id AND b2.status = 'CONFIRMED' AND b2.booking_id <> b1.booking_id
  JOIN shows s2   ON s2.show_id = b2.show_id AND s2.movie_id <> s1.movie_id
  JOIN movies m2  ON m2.movie_id = s2.movie_id
 WHERE b1.status = 'CONFIRMED'
 GROUP BY m2.movie_id, m2.title
 ORDER BY fans_in_common DESC
 LIMIT 5;
```

**14. Surge pricing.** `fn_surge_multiplier(show_id)` returns 1.0, 1.1 or 1.2 from occupancy (for example above 60% and above 80%). An event updates the price of **AVAILABLE** seats only; LOCKED and BOOKED seats keep their price, which is exactly why prices are snapshotted.

**15 and 16. Summary tables and archiving.** `daily_revenue_summary(day, theatre_id, revenue, tickets)` refreshed nightly by an event with `INSERT ... ON DUPLICATE KEY UPDATE`; the dashboard reads the summary and falls back to live queries for today. To keep `show_seats` small, an event deletes **AVAILABLE and expired** rows of past shows in batches. Keep BOOKED rows, because `booking_seats` references them.

---

## 23. Security hardening plan

The goal is defence in depth: the browser, the API and the database each enforce the rules independently, so a mistake in one layer is caught by the next.

### 23.1 Threat model

| Asset | Who might attack | Typical attack | Main controls (sections below) |
| --- | --- | --- | --- |
| Accounts and passwords | Outsiders, credential stuffers | Brute force, stolen tokens, token forgery | bcrypt, throttling, RS256 with pinned algorithm, refresh rotation |
| Other users' bookings and tickets | Logged-in customers | Changing an id in the URL (IDOR), guessing ticket codes | Ownership checks in SQL, random ticket codes |
| Seat inventory and prices | Customers, bots | Seat hoarding, price tampering, race conditions | Server-side pricing, limits, locks, idempotency |
| Admin functions | Customers, outsiders | Privilege escalation, mass assignment | Role middleware + DCL, strict binding, audit |
| Database | Anyone reaching the API | SQL injection, exposed port, over-privileged account | Prepared statements, least privilege, network isolation |
| History and logs | Insiders, compromised admin | Editing audit or payment records | Append-only triggers, read-only grants |
| Availability | Anyone | Request floods, slow connections, SSE exhaustion | Rate limits, timeouts, connection caps |
| Secrets | Anyone with repo or image access | Keys or passwords in git or logs | Env/secret files, scanning, never logging secrets |

### 23.2 Mapping to the OWASP Top 10 (2021 categories)

| Category | How this project addresses it |
| --- | --- |
| A01 Broken access control | Ownership checks in every booking query, role middleware, DCL roles, admin routes separated, tests for IDOR |
| A02 Cryptographic failures | bcrypt, RS256, TLS, random ticket codes, hashed refresh tokens, no secrets in git |
| A03 Injection | Prepared statements only, JSON-array seat ids, sort allowlists, LIKE escaping, no multi-statement DSN |
| A04 Insecure design | Server-side pricing, one pending booking per user, idempotency, lock timeouts, rate limits on business actions |
| A05 Security misconfiguration | Release mode, security headers, strict CORS, no debug endpoints, MySQL not exposed, `local_infile` off |
| A06 Vulnerable components | `govulncheck`, `npm audit`, pinned versions, minimal container images |
| A07 Identification and authentication failures | Password policy, lockout/throttling, refresh rotation with reuse detection, generic error messages |
| A08 Software and data integrity failures | Lockfiles, checksum verification (`go mod verify`), append-only audit, signed payment callback (stretch) |
| A09 Logging and monitoring failures | `audit_log` triggers, `security_events`, request ids, alerts on spikes |
| A10 Server-side request forgery | Backend only calls the fixed TMDB host; no user-supplied URLs are fetched |

### 23.3 Authentication hardening

**Passwords**

- bcrypt cost 12 (benchmark on the demo machine; keep login under about 300 ms).
- Length 10 to 72 **bytes**. bcrypt only uses the first 72 bytes, so enforce the upper limit instead of silently truncating.
- Reject a small list of very common passwords and passwords equal to the email.
- Never reveal whether the email exists: login always says "Invalid email or password", and does a dummy bcrypt compare when the user is not found, so response time does not leak it.

```go
func validPassword(p, email string) bool {
    return len(p) >= 10 && len(p) <= 72 && !commonPasswords[strings.ToLower(p)] &&
        !strings.EqualFold(p, email)
}
```

**Login throttling**

```sql
CREATE TABLE login_attempts (
  attempt_id   BIGINT AUTO_INCREMENT PRIMARY KEY,
  email_hash   CHAR(64) NOT NULL,       -- SHA-256 of lowercase email (no raw emails in this table)
  ip_hash      CHAR(64) NOT NULL,       -- HMAC of the client IP with a server secret
  success      TINYINT(1) NOT NULL,
  attempted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_email_time (email_hash, attempted_at),
  KEY idx_ip_time    (ip_hash, attempted_at)
);
```

Rules: after 5 failures for the same email and IP within 15 minutes, answer 429 for the next 15 minutes; also cap 20 attempts per IP per 15 minutes. Locking by email alone lets an attacker lock out a victim on purpose, so combine email with IP or use increasing delays. Purge old rows with an event.

**JWT (RS256) verification: pin everything**

```go
type Claims struct {
    Role string `json:"role"`
    jwt.RegisteredClaims
}

func (a *Auth) Parse(raw string) (*Claims, error) {
    claims := &Claims{}
    _, err := jwt.ParseWithClaims(raw, claims,
        func(t *jwt.Token) (any, error) { return a.publicKey, nil },
        jwt.WithValidMethods([]string{"RS256"}), // rejects alg=none and HS256 key-confusion attacks
        jwt.WithIssuer("grabmyseat-api"),
        jwt.WithAudience("grabmyseat-web"),
        jwt.WithExpirationRequired(),
        jwt.WithLeeway(5*time.Second),
    )
    return claims, err
}
```

- RSA key of at least 2048 bits (3072 is better); private key file permissions `0600`, never in git, never in the image.
- Include `iss`, `aud`, `exp`, `iat`, `jti`, and a `kid` header so keys can be rotated later.
- Access token lifetime 10 to 15 minutes. The role claim is only used to pick the DB pool and route group; if a user is demoted, the change takes effect within one token lifetime. For destructive admin actions, also re-check the role in the database.

**Refresh tokens: rotation with reuse detection**

```sql
ALTER TABLE refresh_tokens
  ADD COLUMN family_id  CHAR(32)     NOT NULL,     -- one family per login
  ADD COLUMN used_at    DATETIME     NULL,
  ADD COLUMN user_agent VARCHAR(255) NULL,
  ADD COLUMN ip_hash    CHAR(64)     NULL,
  ADD COLUMN created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP;
```

- Generate 32 random bytes with `crypto/rand`; store only the SHA-256 hash.
- On refresh: if the token is unknown, expired or revoked, return 401. If it was already used (`used_at` set), someone replayed it, so **revoke the whole family** and log a `TOKEN_REUSE` security event. Otherwise mark it used and issue a new token in the same family.
- Cookie flags: `HttpOnly`, `Secure`, `SameSite=Strict`, path `/api/auth`.

```go
c.SetSameSite(http.SameSiteStrictMode)
c.SetCookie("rt", refreshToken, 7*24*3600, "/api/auth", "", true, true) // secure, httpOnly
```

Browsers accept `Secure` cookies on `http://localhost`, so this works in development too.

**Password reset and sessions**

```sql
CREATE TABLE password_resets (
  reset_id    BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  token_hash  CHAR(64) NOT NULL UNIQUE,
  expires_at  DATETIME NOT NULL,       -- 15 minutes
  used_at     DATETIME NULL,
  CONSTRAINT fk_pr_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);
```

- Single-use, hashed, short-lived token; the reset link is "emailed" (print it in the dev log or use MailHog).
- The response to "forgot password" is identical whether or not the email exists.
- A successful reset or password change revokes **all** refresh tokens for that user.
- "Logged-in devices" page lists the user's refresh-token families (user agent, last used) with a "log out everywhere" button.

### 23.4 Authorization and business-logic security

- **Ownership in the query, not only in the handler (IDOR protection).** The user id comes from the verified token, never from the request body or URL.

  ```sql
  SELECT ... FROM bookings WHERE booking_id = ? AND user_id = ?;   -- user_id from the JWT
  ```

  A booking that exists but belongs to someone else returns **404**, the same as one that does not exist, so ids cannot be probed.
- **Procedures take `p_user_id` as a parameter filled by Go from the token.** Do not let the client choose it.
- **No mass assignment.** Bind JSON to small request structs that contain only the allowed fields. Never bind straight into a `User` or `Booking` struct, and never accept `role`, `status`, `price`, `total_amount` or `user_id` from the client.
- **The server computes every price.** The client sends seat ids, coupon code and food ids with quantities; `sp_confirm_booking` recomputes totals from `show_seats.price`, `food_items.price` and the coupon rules. Add `CHECK (quantity BETWEEN 1 AND 10)` on `booking_food`.
- **Seat hoarding limits.** One active PENDING booking per user (enforced in `sp_lock_seats`), a cap of 10 seats, a rate limit of about 10 lock calls per minute per user, and release of the previous pending booking when the user starts a new one.
- **Ticket codes must be unguessable.** MySQL `UUID()` generates version-1 values that are time-based and partly predictable, which is not good enough for something that works like a bearer token at the entry gate. Generate 128 random bits instead:

  ```sql
  INSERT INTO bookings (user_id, show_id, status, total_amount, ticket_code)
  VALUES (?, ?, 'PENDING', ?, LOWER(HEX(RANDOM_BYTES(16))));   -- CHAR(32), cryptographically random
  ```

- **Stricter QR scan.** Only confirmed bookings, only inside a time window around the show, and only once:

  ```sql
  UPDATE bookings b
    JOIN shows s ON s.show_id = b.show_id
     SET b.checked_in = 1
   WHERE b.ticket_code = ?
     AND b.status = 'CONFIRMED'
     AND b.checked_in = 0
     AND NOW() BETWEEN s.show_datetime - INTERVAL 2 HOUR AND s.end_datetime;
  -- 0 rows affected = invalid, already used, cancelled, or outside the allowed window
  ```

- **Do not leak who holds a lock.** `v_seat_status` contains `locked_by` for internal use, but the public seat list and SSE stream must only send `status`. The API converts the lock owner into a boolean `mine` for the logged-in user and never sends other users' ids to the browser.
- **Seat ids are passed as a JSON array to the procedure**, not as a comma-separated string that the procedure has to split or concatenate into SQL. This keeps the procedure free of dynamic SQL:

  ```sql
  CREATE PROCEDURE sp_lock_seats(IN p_user_id INT, IN p_show_id INT, IN p_seat_ids JSON)
  SQL SECURITY DEFINER
  BEGIN
    -- ...
    SELECT ss.show_seat_id
      FROM JSON_TABLE(p_seat_ids, '$[*]' COLUMNS (seat_id INT PATH '$')) jt
      JOIN show_seats ss ON ss.show_id = p_show_id AND ss.seat_id = jt.seat_id
     WHERE ss.status = 'AVAILABLE' OR (ss.status = 'LOCKED' AND ss.locked_until < NOW())
     ORDER BY ss.seat_id
       FOR UPDATE;
    -- compare row count with JSON_LENGTH(p_seat_ids), else ROLLBACK
  END
  ```

  Verify with `EXPLAIN` that the join uses `uq_show_seat`, so only the requested rows are locked. If your MySQL version rejects `FOR UPDATE` on this form, fall back to doing the locking in Go with `IN (?, ?, ?)` built from `?` placeholders only (integers validated first), sorted ascending.

### 23.5 Input validation and injection defence

- **Prepared statements everywhere**, with bound parameters. Keep `multiStatements` **off** in the MySQL DSN (the default) so a stray `;` can never run a second statement. Leave `interpolateParams` at its default of `false` so the driver uses real server-side prepared statements, which is also easy to explain in the viva.
- **Never concatenate user input into SQL.** Placeholders cannot be used for `ORDER BY` or column names, so map allowed values explicitly:

  ```go
  var movieSort = map[string]string{
      "rating":  "m.rating DESC",
      "release": "m.release_date DESC",
      "title":   "m.title ASC",
  }
  order, ok := movieSort[c.DefaultQuery("sort", "release")]
  if !ok { c.JSON(400, gin.H{"error": "invalid sort", "code": "BAD_REQUEST"}); return }
  q := baseQuery + " ORDER BY " + order // value comes from the map, never from the user
  ```

- **Escape LIKE wildcards** in search text and cap its length (for example 50 characters):

  ```go
  func escapeLike(s string) string {
      return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
  }
  ```

- **Limit request size and reject unknown fields:**

  ```go
  binding.EnableDecoderDisallowUnknownFields = true      // strict JSON binding in Gin

  func BodyLimit(n int64) gin.HandlerFunc {
      return func(c *gin.Context) {
          c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, n)
          c.Next()
      }
  }
  ```

- **Validate types and ranges:** ids are positive integers, `ticket_code` matches `^[0-9a-f]{32}$`, page size is at most 100, dates parse strictly, seat id list is 1 to 10 unique integers, food quantity is 1 to 10, coupon code matches `^[A-Z0-9_-]{3,20}$`.
- **Stored procedures:** use typed parameters, no `PREPARE`/`EXECUTE` with concatenated strings, no dynamic SQL.
- **Second-order injection:** TMDB titles and overviews are untrusted text too. They go in through prepared statements and are shown as text in React (section 23.8).

### 23.6 API and server hardening (Gin)

```go
gin.SetMode(gin.ReleaseMode)
r := gin.New()
r.SetTrustedProxies(nil) // trust no proxy: ClientIP() is the real peer, so X-Forwarded-For cannot spoof rate limits
r.Use(gin.Recovery(), middleware.RequestID(), middleware.Logger(), middleware.SecureHeaders(), middleware.CORS(cfg),
      middleware.BodyLimit(1<<20))

srv := &http.Server{
    Addr:              ":8080",
    Handler:           r,
    ReadHeaderTimeout: 5 * time.Second,   // slow-header (Slowloris) protection
    ReadTimeout:       15 * time.Second,
    IdleTimeout:       60 * time.Second,
    MaxHeaderBytes:    1 << 20,
    // No global WriteTimeout because SSE streams stay open; set deadlines per route
    // with http.NewResponseController(c.Writer).SetWriteDeadline(...) for normal handlers.
}
```

If you later place Caddy or nginx in front, call `SetTrustedProxies` with that proxy's address only.

**Security headers**

```go
func SecureHeaders() gin.HandlerFunc {
    return func(c *gin.Context) {
        h := c.Writer.Header()
        h.Set("X-Content-Type-Options", "nosniff")
        h.Set("X-Frame-Options", "DENY")
        h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
        h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        if c.Request.TLS != nil {
            h.Set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        }
        c.Next()
    }
}
```

Add `Cache-Control: no-store` on authenticated routes (bookings, tickets, profile) so personal data is not cached. The frontend host sets a Content-Security-Policy (section 23.8).

**CORS:** an exact allowlist of origins from env (never `*` together with credentials), only the methods and headers you use.

**Rate limits (starting values)**

| Route | Limit | Key |
| --- | --- | --- |
| `POST /auth/login` | 5 per minute, plus lockout rule above | IP and email |
| `POST /auth/register` | 3 per hour | IP |
| `POST /auth/forgot-password` | 3 per hour | IP and email |
| `POST /shows/:id/lock` | 10 per minute | user |
| `POST /coupons/validate` | 10 per minute | user |
| `POST /admin/scan` | 60 per minute | admin user |
| Public GET endpoints | 120 per minute | IP |
| SSE connections | 5 open per IP, 1000 total | IP |

Use `golang.org/x/time/rate` or a Gin rate-limit middleware. Return 429 with `Retry-After`, and record `RATE_LIMIT` security events.

**Errors and information leakage**

- Return the standard error shape from section 19; **never** return raw MySQL error text, stack traces or SQL to the client. Log details server-side with the request id.
- Use the same message for "not found" and "not yours".
- Disable debug routes (`pprof`, Swagger UI, Gin debug mode) outside development.

**SQL Inspector and dev endpoints (high risk)**

The inspector shows SQL and parameters, which can contain personal data. Make it safe by design:

- Compile it in only with a build tag (for example `-tags dev`) or enable it only when `APP_ENV=dev`.
- Require the ADMIN role and a localhost client address.
- Redact parameters for any statement that touches `users`, `refresh_tokens` or `password_resets`.
- Keep the ring buffer small (for example 200 entries) and in memory only.
- Return 404, not 403, when disabled.

**Availability:** per-query context timeouts (for example 3 seconds), `db.SetMaxOpenConns` and `SetConnMaxLifetime`, `innodb_lock_wait_timeout=5` so a stuck lock fails fast, and `MAX_EXECUTION_TIME` hints on heavy analytics `SELECT`s.

### 23.7 Database hardening

**Accounts: separate duties**

| Account | Purpose | Privileges |
| --- | --- | --- |
| `gms_migrator` | Runs migrations only, used from CI or a one-off command | DDL on `grabmyseat`; never used by the running server |
| `gms_customer` | Customer pool | `customer_role` only |
| `gms_admin` | Admin pool | `admin_role` only |
| `root` | Administration | Not used by the app; strong password; no remote login |

```sql
-- Hardened versions of the users from section 4
CREATE USER 'gms_customer'@'172.%' IDENTIFIED BY '<long random secret>'
  REQUIRE SSL
  WITH MAX_USER_CONNECTIONS 50;

CREATE USER 'gms_admin'@'172.%' IDENTIFIED BY '<long random secret>'
  REQUIRE SSL
  WITH MAX_USER_CONNECTIONS 10;
```

- Replace `'%'` with the Docker network range (or the backend host) so the accounts cannot log in from anywhere else. Resource limits such as `MAX_USER_CONNECTIONS` are another nice DCL example.
- TLS to MySQL: MySQL 8 generates certificates automatically; use `tls=true` or a custom CA in the Go DSN. Treat this as an optional last step, since it can complicate local setups.
- Remove anonymous users and the `test` database if present (`mysql_secure_installation`).
- Run MySQL with `--local-infile=0` so `LOAD DATA LOCAL` cannot be abused.
- Keep strict SQL mode (the MySQL 8 default). Do not relax it to make a failing insert pass.
- Do not publish port 3306 to the network. In Docker, either publish only to loopback (`127.0.0.1:3306:3306`) or not at all and use `docker compose exec mysql mysql ...`.
- Triggers and `DEFINER` procedures run with the definer's rights; create them with the migrator account, keep the definer account's password out of the app, and review each `SECURITY DEFINER` procedure like a privileged API: validate every parameter and expose only what the caller needs.
- Append-only `audit_log`, `payments` and `cancellations` (section 22.3).
- Encrypt backups and keep them off the database host (section 24.1). Optionally enable InnoDB tablespace encryption and say in the report why it was or was not used.

**Hardened Docker Compose (excerpt)**

```yaml
services:
  mysql:
    image: mysql:8.0            # pin an exact tag in your repo
    command: ["--event-scheduler=ON", "--local-infile=0", "--innodb-lock-wait-timeout=5"]
    environment:
      MYSQL_ROOT_PASSWORD_FILE: /run/secrets/mysql_root
    secrets: [mysql_root]
    networks: [internal]        # no ports: published
    volumes: [mysql_data:/var/lib/mysql]

  backend:
    build: ./backend
    user: "10001:10001"          # non-root
    read_only: true
    cap_drop: [ALL]
    security_opt: ["no-new-privileges:true"]
    env_file: .env
    depends_on: [mysql]
    networks: [internal, public]
    ports: ["8080:8080"]

networks:
  internal: { internal: true }   # containers here cannot reach the internet
  public: {}

secrets:
  mysql_root:
    file: ./secrets/mysql_root.txt

volumes:
  mysql_data:
```

Keep Kafka on the `internal` network too. Message payloads should contain ids and statuses only, never emails or personal details.

### 23.8 Frontend hardening

- React escapes text by default. **Never use `dangerouslySetInnerHTML`** for TMDB overviews or user reviews; render them as plain text.
- Trailer links: allow only `https://www.youtube-nocookie.com/embed/<id>` after checking the id format; add `sandbox` and `referrerpolicy` to any iframe. All external links use `rel="noopener noreferrer"`.
- Keep the access token in memory only, never in `localStorage` or `sessionStorage`. Do not put tokens or personal data in URLs.
- Send a **Content-Security-Policy** from the host that serves the frontend, for example:

  ```
  default-src 'self'; img-src 'self' https://image.tmdb.org data:; script-src 'self';
  style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-src https://www.youtube-nocookie.com;
  frame-ancestors 'none'; base-uri 'self'; form-action 'self'
  ```

  Tighten or loosen it based on what actually breaks (Tailwind and some UI libraries need inline styles).
- Do not render anything from the `?redirect=` parameter without checking it is a same-site path.
- Validate on the client for usability only; the server is the authority.
- Review reviews and notification text for length limits and strip control characters when storing.
- Run `npm audit` and keep a lockfile; avoid unnecessary packages.

### 23.9 Secrets, supply chain and containers

- Secrets come from environment variables or Docker secrets, never from source. `.gitignore` covers `.env`, `keys/`, `secrets/`.
- Add **gitleaks** (or similar) as a pre-commit hook and CI step. If a secret is ever committed, rotate it; deleting the commit is not enough.
- Run `govulncheck ./...`, `go mod verify`, `gosec ./...` and `staticcheck ./...` in CI.
- Pin image tags and dependency versions; use multi-stage builds and a minimal final image; run as a non-root user; no shell tools in the runtime image.
- Rotate the JWT key pair and DB passwords before the final demo, and describe how `kid` supports rotation.
- Kafka and MySQL are never reachable from outside the compose network.

### 23.10 Logging, audit and monitoring

```sql
CREATE TABLE security_events (
  event_id    BIGINT AUTO_INCREMENT PRIMARY KEY,
  event_type  ENUM('LOGIN_OK','LOGIN_FAIL','LOCKOUT','TOKEN_REUSE','FORBIDDEN',
                   'RATE_LIMIT','SCAN_FAIL','ADMIN_ACTION','PASSWORD_CHANGE') NOT NULL,
  user_id     INT NULL,
  ip_hash     CHAR(64) NULL,
  detail      JSON NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_type_time (event_type, created_at)
);
```

- **Log:** request id, route, status, latency, user id (not email), and security events. **Never log:** passwords, tokens, refresh cookies, full DSNs, private keys, or full request bodies of auth routes.
- Every admin write also creates an `ADMIN_ACTION` event (who, what, which id).
- Add an admin "Security events" page with a simple spike view (failed logins per hour) to show in the demo.
- Use structured logging (`log/slog`) with the request id in every line, so one request can be traced end to end.

### 23.11 Privacy and data protection

- Collect only what is needed: name, email, optional phone. No card data exists in the system.
- Mask personal data in logs and in the SQL Inspector; show masked email and phone (for example `s***@mail.com`) in admin lists.
- Provide account deletion through anonymisation (section 22.3, item 10) so accounting records stay valid while personal data is removed. Mention data minimisation and erasure in the report (for example under India's DPDP Act 2023), without claiming formal compliance.
- State a retention rule: expired idempotency keys, login attempts and old notifications are purged by events.

### 23.12 Security testing plan

| Test | How | Expected result |
| --- | --- | --- |
| SQL injection | Send `' OR 1=1 --` and similar payloads in search, login, coupon; optionally run `sqlmap` against a local copy | No data leak, no SQL errors in responses |
| IDOR | Log in as user A, request user B's booking id and ticket | 404 every time |
| Privilege escalation | Customer token on `/api/admin/*`; customer pool running `DELETE FROM movies` | 403 from middleware, error 1142 from MySQL |
| JWT attacks | Tampered payload, `alg: none`, HS256 signed with the public key, expired token, wrong `aud` | All rejected with 401 |
| Refresh reuse | Use the same refresh token twice | Second use fails and the family is revoked |
| Brute force | Script 20 wrong passwords | 429 after the threshold, event logged |
| Mass assignment | Add `"role":"ADMIN"` and `"price":1` to register and lock bodies | Ignored or rejected |
| Price tampering | Send a client-side total to confirm | Ignored; server total used |
| Seat race | 50 goroutines on one seat; also two browsers | Exactly one success; `sp_check_integrity` returns no rows |
| Double click / retry | Repeat confirm with the same `Idempotency-Key` | One charge, same response replayed |
| Ticket reuse | Scan the same QR twice, scan a cancelled booking, scan outside the window | Only the first valid scan succeeds |
| Audit tampering | `UPDATE`/`DELETE` on `audit_log` as admin and as root | Blocked by trigger |
| Headers and TLS | Check with browser dev tools or `curl -I`, run OWASP ZAP baseline scan | Expected headers present, no high findings |
| Dependency scan | `govulncheck`, `npm audit`, `gosec` | No unresolved high issues |

**"Attack day" demo (2 minutes in the viva):** show a SQL injection attempt returning nothing, an IDOR request returning 404, a tampered JWT returning 401, the rate limit returning 429, the customer pool being denied a `DELETE`, a failed audit-log edit, and a second QR scan being refused. Evidence of attacks that fail is more convincing than a list of features.

### 23.13 Security checklist for the report

- [ ] bcrypt cost 12, password length 10 to 72 bytes, no plaintext anywhere
- [ ] RS256 with pinned algorithm, issuer, audience and expiry; keys outside git
- [ ] Refresh tokens hashed, rotated, reuse detected, cookie flags set
- [ ] Login throttling and generic error messages
- [ ] Ownership check in every user-scoped query (IDOR tests pass)
- [ ] Server-side price calculation; no client-supplied totals
- [ ] Prepared statements only; allowlists for sort fields; LIKE escaping
- [ ] Body size limit, strict JSON, validated ids and enums
- [ ] Idempotency keys on lock, confirm and cancel
- [ ] Random 128-bit ticket codes; strict one-time scan rule
- [ ] DCL roles, separate migrator account, host-restricted users, connection limits
- [ ] Append-only `audit_log`, read-only `payments` and `cancellations`
- [ ] MySQL and Kafka not published to the network; `local_infile` off
- [ ] Security headers, strict CORS, trusted proxies configured, debug endpoints off
- [ ] SQL Inspector disabled outside dev, parameters redacted
- [ ] `security_events` recorded and visible to admin
- [ ] Secrets scanned (gitleaks); dependencies scanned (govulncheck, npm audit)
- [ ] Backups encrypted and restore tested
- [ ] Security test table run, with screenshots saved

---

## 24. Reliability, operations, testing and demo readiness

### 24.1 Backup and point-in-time recovery

Backup and recovery is part of the DBMS syllabus, so show it working.

```bash
# Logical backup: consistent snapshot, includes procedures, triggers and events
mysqldump --single-transaction --routines --triggers --events \
          --set-gtid-purged=OFF -u backup_user -p grabmyseat > gms_backup.sql

# Restore into an empty database
mysql -u root -p -e "CREATE DATABASE gms_restore"
mysql -u root -p gms_restore < gms_backup.sql
```

- Users, roles and grants live in the `mysql` system schema, not in the `grabmyseat` dump; keep `security.sql` in the repo and re-run it after a restore.
- **Point-in-time recovery:** keep binary logging on (default in MySQL 8). To recover to just before a mistake, restore the last dump, then replay logs up to the chosen time:

  ```bash
  mysqlbinlog --start-datetime="2026-10-04 10:00:00" --stop-datetime="2026-10-04 10:42:00" \
              binlog.000012 | mysql -u root -p gms_restore
  ```

- **Demo:** delete a table or a set of rows on purpose, then recover and show the data back. Use a dedicated `backup_user` with only `SELECT, SHOW VIEW, TRIGGER, EVENT, LOCK TABLES` plus `PROCESS` as needed.
- Encrypt backup files (for example with `age` or `gpg`) and store a copy away from the database host. A backup that has never been restored is not a backup, so restore once before the review.

### 24.2 Observability and performance

- `GET /healthz` (process is up) and `GET /readyz` (can reach MySQL, and Kafka if enabled); use them in Docker health checks.
- Structured logs with request id; log slow requests above a threshold.
- Turn on the MySQL **slow query log** (`slow_query_log=ON`, `long_query_time=0.5`) and look at it after the load test.
- Use `EXPLAIN ANALYZE` (MySQL 8.0.18 or later) on the main queries, before and after indexing; save outputs for the report.
- Optional: `performance_schema` or `sys.statements_with_full_table_scans` to find missing indexes.

### 24.3 Resilience

- Retry once automatically on deadlock (MySQL error 1213) and lock wait timeout (1205); never retry non-idempotent actions without the idempotency key.
- Graceful shutdown: on SIGTERM stop accepting requests, close SSE streams, finish in-flight transactions.
- Kafka down: bookings still work; SSE uses the in-process hub; notifications are queued in the `notifications` table.
- MySQL restart: connection pool reconnects; the event scheduler flag survives because it is in the compose command (section 6.1).
- Frontend: SSE reconnects automatically; on reconnect, refetch the seat map; handle the countdown reaching zero; handle `409` and `429` gracefully with toasts.

### 24.4 Testing strategy

| Level | What | Tools |
| --- | --- | --- |
| SQL tests | Each trigger, procedure and constraint with a passing and a failing case, run by a script against a throwaway schema | `.sql` files plus a small shell or Go runner |
| Go unit tests | Password rules, JWT parsing (including attacks), price calculation, error mapping | `testing`, table-driven tests |
| Go integration tests | Real MySQL in a container, full lock-confirm-cancel flow, IDOR tests | `testcontainers-go` or docker compose |
| Concurrency | 50 goroutines on one seat; many users on many seats; integrity check afterwards | Go tests with `-race` |
| Load | 100 to 200 virtual users browsing and locking; watch slow query log | `k6` |
| Frontend | Component tests for the seat map and countdown | Vitest and React Testing Library |
| End to end | Browse, lock, pay, ticket, cancel; record it as a fallback video | Playwright |

Minimal CI (GitHub Actions): `go vet`, `staticcheck`, `gosec`, `govulncheck`, Go tests with a MySQL service container, `npm audit`, `eslint`, `gitleaks`.

### 24.5 Demo readiness

- **Reset script:** `make demo-reset` (or a shell script) drops and recreates the schema, runs migrations, security SQL and seed data, then restores a known-good dump. Run it right before the viva.
- **Known accounts:** one admin and a few customers with documented demo passwords, used only in the demo environment and rotated afterwards.
- **Lock duration:** read `LOCK_MINUTES` from config so you can use 1 to 2 minutes for the expiry demo and 10 for normal use.
- **Network:** do not depend on venue Wi-Fi. TMDB images need internet, so keep a pre-loaded browser cache or a local copy for the demo (check TMDB's terms before storing images).
- **Fallbacks:** screenshots and a short screen recording of the full flow; a local MySQL dump on a USB drive.
- **Rehearse:** run the 7-step demo script from section 13 plus the attack-day demo and time it; keep the SQL Inspector open in a second tab.
- **Split the roles:** one person drives the UI, one answers database questions, so the viva does not stall.

### 24.6 Documentation to produce as you build

- ER diagram (generate from MySQL Workbench reverse engineering and clean it up) and relational schema.
- **Data dictionary:** every table and column with type, constraint and meaning (a spreadsheet or Markdown table).
- README with setup in three commands, environment variables, demo accounts and the reset command.
- API reference (the tables in section 20, optionally an OpenAPI file).
- Test evidence: query outputs, EXPLAIN before and after, concurrency and security test results, screenshots.
- A short "design decisions" page: why triggers vs Go, why snapshots, why two DB users, why Kafka is outside the critical path.

---

## 25. Scope control and updated plan

### 25.1 Priority tiers

The plan is large. Build in this order and stop adding when time runs out.

| Tier | Meaning | Contents |
| --- | --- | --- |
| **Must** | The project fails or loses marks without it | Schema with all constraints and indexes; seed data and TMDB import; seat lock, confirm and cancel with transactions; core triggers and procedures; query catalog; DCL roles and two pools; JWT RS256 and bcrypt; prepared statements; concurrency test; ER and report; ideas 1 to 5 from section 22 (overlap trigger, integrity checker, append-only audit, idempotency, backup demo); the security basics in 25.2 |
| **Should** | Clearly improves marks and polish | Live seat map (SSE), checkout countdown, coupons, refunds, admin dashboard, SQL Inspector (dev-only), waitlist, QR scan; ideas 6 to 11 (mass cancel, seat blocking, soft delete, full-text search, anonymisation, password reset and sessions); the security tests and attack-day demo |
| **Could** | Only if time remains | Food combos, Kafka, loyalty ledger, recommendations, surge pricing, summary tables, archiving, reminders, TOTP 2FA, signed payment callback, hash-chained audit |

### 25.2 If time is short: the 12 security items to keep

1. bcrypt with password length rules and generic login errors
2. RS256 verification with pinned algorithm, issuer, audience and expiry
3. Ownership checks in SQL for every booking route (IDOR)
4. Server-side price calculation
5. Prepared statements and sort allowlists
6. DCL roles with two pools and a documented permission-denied demo
7. Random ticket codes and the strict scan rule
8. Login throttling and basic rate limits
9. Idempotency keys on confirm and cancel
10. Append-only `audit_log`
11. MySQL not exposed, secrets out of git, SQL Inspector dev-only
12. Security headers and strict CORS

### 25.3 Changes to the roadmap

| Phase | Add these tasks |
| --- | --- |
| 1 | Add `duration_min`, `status` and `end_datetime` to `shows`; `is_active` columns; `login_attempts`, `idempotency_keys`, `security_events`, `password_resets`; extra `refresh_tokens` columns; ticket codes via `RANDOM_BYTES` |
| 2 | Add queries for full-text search and recommendations to the catalog |
| 3 | Overlap trigger, append-only audit triggers, `sp_check_integrity`, `sp_cancel_show`, `sp_delete_account`, JSON seat id parameter, `v_seat_status` |
| 4 | Security middleware (headers, body limit, rate limits, request id), JWT hardening, refresh rotation, idempotency middleware, `.http` tests for the attack list, backup and restore demo |
| 5 | Frontend security (CSP, no `dangerouslySetInnerHTML`, in-memory token), idempotency header, friendly 409 and 429 handling |
| 6 | Security events page, integrity page, CI with scanners, `make demo-reset`, attack-day rehearsal, final restore test |

### 25.4 Extra viva questions to prepare

| Likely question | Short answer to prepare |
| --- | --- |
| How do you stop one user viewing another user's booking? | The query includes `user_id` from the verified token, a foreign booking returns 404, and tests cover it |
| Why not trust the role in the JWT alone? | It is only used to choose the route group and DB pool; MySQL privileges are the real enforcement, so a forged role still fails at the database |
| What stops a forged token? | RS256 signature verified with the public key, algorithm pinned, issuer, audience and expiry checked |
| What happens if the same payment request is sent twice? | The idempotency key makes the second call return the stored result; no second charge or booking |
| Why is MySQL `UUID()` not used for ticket codes? | Version-1 UUIDs are time-based and partly predictable; ticket codes use 128 random bits from `RANDOM_BYTES` |
| How do you recover from accidental data loss? | Restore the last mysqldump and replay binary logs to just before the mistake (demo ready) |
| How do you stop two overlapping shows on one screen? | A trigger plus a generated end-time column enforce it in the database, even for direct SQL |
| How do you prove no double bookings happened? | `sp_check_integrity` returns no rows after the 50-goroutine test, and the unique key plus row locks prevent them |
| Can an admin change history? | No: audit and payment tables are read-only to admin and protected by triggers |
| What is a SECURITY DEFINER procedure and what is the risk? | It runs with its creator's privileges, so it must validate all inputs and expose only the intended action |
| Why a column-level GRANT for the scanner? | Least privilege: it may update `checked_in` and nothing else on `bookings` |
| What does a generated column give you here? | `end_datetime` is computed by MySQL from start time and duration, so overlap checks cannot drift |
| How would the system scale? | Indexes, summary tables, archived seats, read replica for analytics, SSE fan-out via Kafka; the write path stays a short transaction |

### 25.5 Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Too many features, nothing polished | Follow the tiers; freeze Could items two weeks before the final |
| One person holds all the database knowledge | Everyone reads `security.sql` and the procedure list; pair on the lock procedure |
| Demo fails because of environment | Reset script, local dump, recorded video, rehearsal on the demo machine |
| Event scheduler or Kafka silently off | Health page shows scheduler status; checks in the pre-demo list |
| Security work breaks the demo (CSP, TLS, strict CORS) | Add one control at a time with tests; keep a dev profile and a "hardened" profile |
| TMDB or network unavailable | Seed from a saved JSON snapshot of the import |
| Time zone mismatch between Go and MySQL | Decide on IST or UTC once, set the session time zone, use `NOW()` inside SQL for lock decisions |

---

*End of document.*
