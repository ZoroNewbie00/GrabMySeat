<div align="center">

# 🎬 GrabMySeat

### *Enterprise-Grade Cinema Seat Booking Platform & DBMS Academic Showpiece*

A full-stack, concurrency-hardened cinema ticketing platform built to demonstrate advanced transaction management, pessimistic row locking, least-privilege database role separation, and real-time distributed state synchronization.

[![Go Version](https://img.shields.io/badge/Go-1.26-00ADD8?style=for-the-badge&logo=go&logoColor=white)](https://golang.org)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://reactjs.org)
[![MySQL](https://img.shields.io/badge/MySQL-8.0-4479A1?style=for-the-badge&logo=mysql&logoColor=white)](https://mysql.com)
[![Apache Kafka](https://img.shields.io/badge/Kafka-KRaft-231F20?style=for-the-badge&logo=apachekafka&logoColor=white)](https://kafka.apache.org)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com)
[![Turborepo](https://img.shields.io/badge/Turborepo-Monorepo-EF4444?style=for-the-badge&logo=turborepo&logoColor=white)](https://turbo.build)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=for-the-badge&logo=docker&logoColor=white)](https://docker.com)

[Architecture](#-architecture--design-philosophy) •
[Dual-Pool Security](#-least-privilege--dual-connection-pools) •
[Concurrency & Locking](#-seat-locking-lifecycle--concurrency-control) •
[Live SQL Inspector](#-live-sql-inspector) •
[Quickstart](#-quickstart--local-setup) •
[Database Schema](#-database-schema--relational-design) •
[Viva Defense Guide](#-dbms-viva-defense-guide)

---

</div>

<div align="center">
  <img src="apps/web/demo.gif" alt="GrabMySeat Demo" width="850px" style="border-radius: 10px; box-shadow: 0 8px 30px rgba(0,0,0,0.3);" />
</div>

---

## 🌟 Overview

**GrabMySeat** is engineered from first principles as an educational and production-minded demonstration of **Database Management Systems (DBMS)** concepts. Unlike typical web applications where the database is treated merely as a passive storage dump behind an ORM, GrabMySeat places **MySQL 8 at the authoritative core of all business invariants**:

- **Zero Client Trust**: Ticket prices, discount calculations, user roles, seat states, and booking totals are strictly computed within MySQL views, triggers, and stored procedures.
- **Pessimistic Seat Holds**: A multi-user seat reservation flow powered by `SELECT ... FOR UPDATE` row locks, 10-minute lease holds, and an automated background event scheduler.
- **DCL-Enforced Authorization**: Dual database connection pools (`gms_customer` and `gms_admin`) enforce permissions at the database driver level. Authorization violations trigger native MySQL error `1044`, preventing application privilege escalation.
- **Real-Time Stream Sync**: Distributed Server-Sent Events (SSE) and Apache Kafka broadcast seat lock and release events instantly across concurrent browser sessions.
- **In-Browser SQL Inspector**: A built-in developer console allowing students and viva evaluators to inspect real query statements, transaction boundaries, and `EXPLAIN` execution plans live during booking.

### Authentication and persistent sessions

The email/password sign-in flow uses short-lived RS256 access tokens and rotating
refresh tokens:

- The access token is kept in frontend memory only; it is never written to
  `localStorage` or `sessionStorage`.
- The refresh token is stored server-side as a hash and sent to the browser in a
  persistent, `HttpOnly`, `SameSite=Lax` cookie.
- On a page reload or a new visit, the frontend calls `POST /api/auth/refresh`.
  The browser sends the cookie automatically, the backend rotates it, and a new
  access token is issued.
- Logging out revokes the refresh token and clears the cookie. The default refresh
  lifetime is seven days (`JWT_REFRESH_TTL=168h`).

This keeps the user signed in across browser restarts without exposing the long-
lived credential to JavaScript. In local HTTP development, keep
`JWT_COOKIE_SECURE=false`; production configuration requires
`JWT_COOKIE_SECURE=true` and HTTPS.

---

## 🏗 Architecture & Design Philosophy

The system runs as an isolated, high-performance monorepo coordinated via **Turborepo**:

```mermaid
graph TD
    User([Browser / Client]) -->|HTTP / JSON| Web[React 18 SPA<br/>Create React App + Tailwind]
    Web -->|REST API / SSE| API[Go 1.26 + Gin HTTP Engine]
    
    subgraph "Backend Auth & Dispatch"
        API -->|Extract JWT RS256| Auth{Principal Role?}
    end

    subgraph "Dual MySQL Connection Pools"
        Auth -->|Role: CUSTOMER| PoolCust[gms_customer Pool<br/>DML & DEFINER Procedures Only]
        Auth -->|Role: ADMIN| PoolAdmin[gms_admin Pool<br/>Catalogue DDL & Analytics Views]
    end

    PoolCust --> DB[(MySQL 8 Database<br/>grabmyseat)]
    PoolAdmin --> DB

    subgraph "Background & Real-Time Sync"
        API -->|Publish Events| Kafka[Apache Kafka KRaft]
        Kafka --> SSEHub[SSE Fan-Out Hub]
        SSEHub -->|Push Seat State| Web
        DB -->|ev_release_expired_locks| Cron[Event Scheduler<br/>1-Min Interval]
    end
```

### Key Architectural Invariants

| Component | Responsibility | Enforcement Mechanism |
| :--- | :--- | :--- |
| **Frontend** (`apps/web`) | User experience, seat matrix rendering, countdown timers, SQL Inspector UI | React 18, Create React App, Tailwind CSS |
| **API Layer** (`apps/api`) | Transport validation, rate limiting, RS256 token verification, connection dispatch | Go + Gin, `sqlx`, raw prepared statements |
| **Database** (`db/`) | Invariant checks, concurrency control, calculations, audit trails | MySQL 8, InnoDB, DCL grants, Triggers |
| **Event Bus** | Asynchronous decoupling for waitlists, audit logging, and SSE stream sync | Apache Kafka (KRaft mode, no ZooKeeper) |

---

## 🔒 Least Privilege & Dual Connection Pools

Rather than relying on vulnerable application-level `if (user.role === 'admin')` statements, GrabMySeat enforces authorization using **Data Control Language (DCL)** directly in MySQL:

```
                          ┌──────────────────────────┐
                          │  Incoming HTTP Request   │
                          └─────────────┬────────────┘
                                        │ (RS256 JWT Claim)
                         ┌──────────────┴──────────────┐
                         ▼                             ▼
               [Role = CUSTOMER]              [Role = ADMIN]
                         │                             │
                         ▼                             ▼
             ┌───────────────────────┐     ┌───────────────────────┐
             │   gms_customer Pool   │     │    gms_admin Pool     │
             └───────────┬───────────┘     └───────────┬───────────┘
                         │                             │
    GRANT SELECT on public views                GRANT ALL on catalogue
    GRANT EXECUTE on DEFINER sp_                GRANT SELECT on audit logs
    (DENIED: Direct writes to bookings)         (DENIED: SUPER / SYSTEM_USER)
                         │                             │
                         └──────────────┬──────────────┘
                                        ▼
                           ┌────────────────────────┐
                           │ MySQL 8 Storage Engine │
                           └────────────────────────┘
```

1. **`gms_customer`**:
   - Access limited to public views (`v_available_shows`, `v_show_seat_matrix`) and stored procedures (`sp_lock_seats`, `sp_confirm_booking`, `sp_cancel_booking`).
   - Direct table modifications on financial or audit tables return **MySQL Error 1044 (Access Denied)**.
2. **`gms_admin`**:
   - Full management over catalogues, theatres, movies, screens, pricing tiers, and coupons.
   - Read access to `audit_log` and `v_daily_revenue_analytics`.

---

## ⚡ Seat Locking Lifecycle & Concurrency Control

Preventing double-booking during high-traffic sales is the central engineering challenge of ticketing systems. GrabMySeat implements a 4-stage locking lifecycle:

```
[Seat: AVAILABLE]
       │
       │ User initiates checkout (POST /api/shows/:id/seats/lock)
       ▼
[Atomic Transaction: SELECT ... FOR UPDATE]
       │ ── Check if seats are AVAILABLE or locked_until < NOW()
       │ ── Set status = 'LOCKED', locked_until = NOW() + INTERVAL 10 MINUTE
       ▼
[Seat: LOCKED (10-Minute Lease)] ──> Broadcast via SSE / Kafka
       │
       ├─────────────────────────────────┐
       │ (User completes payment)        │ (10 minutes expire without payment)
       ▼                                 ▼
[Seat: BOOKED]                   [Background Event: ev_release_expired_locks]
  - Generate ticket QR code        - Status reverts to AVAILABLE
  - Record immutable payment       - Lock cleared, next customer can book
```

### Concurrency Guarantees
- **Row-Level Locks**: `sp_lock_seats` acquires locks with `SELECT ... FOR UPDATE` inside a short transaction (~30ms), avoiding prolonged table locks.
- **Fail-Fast Timeout**: `innodb_lock_wait_timeout` is tuned to **15 seconds**, mapping any lock contention directly to HTTP `409 Conflict`.
- **Automatic Deadlock Retries**: The Go backend intercepts MySQL error `1213 (Deadlock detected)` and transparently retries the transaction.

---

## 🔍 Live SQL Inspector

Built directly into the web application, the **SQL Inspector** lets students, teachers, and examiners view the actual database queries triggered by each user interaction in real time:

- **Statement Inspection**: See the exact parameterized queries, stored procedure calls, and transaction boundaries (`START TRANSACTION`, `COMMIT`, `ROLLBACK`).
- **Query Execution Times**: Monitor roundtrip query latency in milliseconds.
- **Execution Plans**: View `EXPLAIN` query plans showing index usage (`type: ref/range`, `key: idx_shows_movie_time`) and scanned rows.
- **Isolation Verification**: Inspect the transaction isolation level (`READ COMMITTED`) active for each connection pool.

---

## 📁 Repository Structure

```
GrabMySeat/
├── apps/
│   ├── api/                     # High-performance Go + Gin backend
│   │   ├── cmd/api/main.go      # Server bootstrap and graceful shutdown
│   │   ├── internal/
│   │   │   ├── auth/            # RS256 JWT, bcrypt cost 12, TOTP 2FA
│   │   │   ├── config/          # Strict runtime config with startup validation
│   │   │   ├── database/        # Dual sqlx pools with role-based dispatch
│   │   │   ├── dberr/           # MySQL error code -> HTTP status taxonomy
│   │   │   ├── handlers/        # Gin route handlers (auth, shows, checkout, dev)
│   │   │   ├── middleware/      # Rate limiters, security headers, request tracing
│   │   │   ├── repository/      # Prepared statements & queries.sql
│   │   │   └── sse/             # Real-time SSE fan-out hub
│   │   └── .env.example         # Backend environment blueprint
│   └── web/                     # Modern React 18 client
│       ├── src/
│       │   ├── components/      # Seat layout, checkout countdown, SQL Inspector
│       │   ├── context/         # Auth, Hold, and Movie state providers
│       │   ├── pages/           # Home, Movie detail, Seat booking, Admin
│       │   └── services/        # HTTP client, SSE subscriber, and contracts
│       └── .env.example         # Frontend environment blueprint
├── db/
│   ├── migrations/              # Forward-only SQL migrations
│   │   ├── 0001_schema.sql      # 17 tables with constraints, cascades & PKs
│   │   ├── 0002_views.sql       # Analytical and public presentation views
│   │   ├── 0003_procedures.sql  # sp_lock_seats, sp_confirm_booking, etc.
│   │   ├── 0004_triggers.sql    # Audit trails & immutable booking checks
│   │   └── 0005_features.sql    # Dynamic surge pricing & coupon engine
│   ├── seed/                    # Rich dataset with real IMDb Indian movie catalogue
│   ├── security.sql             # User creation & granular DCL grants
│   └── apply.sh                 # Migration runner script
├── docs/                        # Complete project blueprints & viva documentation
│   ├── DESIGN_SYSTEM.md         # UI token specifications and color hierarchy
│   ├── LOCAL_INFRASTRUCTURE.md  # Docker network isolation, backup & PITR drill
│   ├── dbms-viva-examiner.md    # Interactive examiner script & question bank
│   └── GrabMySeat_Plan.md       # Comprehensive 25-section project blueprint
├── scripts/
│   ├── backup-mysqldump.sh      # Automated logical backups with GTID safety
│   └── pitr-restore.sh          # Point-in-time recovery via binary logs
├── docker-compose.yml           # Isolated local environment (MySQL + Kafka + Apps)
├── turbo.json                   # Turborepo task pipeline configuration
└── .env.example                 # Root environment template
```

---

## 🚀 Quickstart & Local Setup

### Verification status

The original schema was live-verified on MySQL 8.0.46. The newer follow-up
migrations and advanced features in the current working tree require a fresh
replay before they can be described as live-verified. Run the database
integration workflow manually, or use WSL/Git Bash locally:

```bash
GMS_ROOT_PASSWORD=... GMS_MIGRATOR_PASSWORD=... \
GMS_CUSTOMER_PASSWORD=... GMS_ADMIN_PASSWORD=... \
MYSQL_CONN="-h127.0.0.1 -P3306" bash db/apply.sh --seed
bash db/tests/verify.sh
```

The API contract is documented in [`docs/openapi.yaml`](docs/openapi.yaml).
MySQL-driven expiry currently reaches browsers through refetch/countdown
fallbacks; direct expiry-to-SSE propagation remains a deliberate follow-up.

### 1. Prerequisites
- **Docker & Docker Compose** (v2.20+)
- **Node.js** (v18.0+) & **npm** (v9.0+)
- **Go** (v1.22+) *(optional if running API locally outside container)*
- **MySQL 8 client** or CLI tools

### 2. Clone & Environment Setup
```bash
git clone https://github.com/ZoroNewbie00/GrabMySeat.git
cd GrabMySeat

# Copy environment templates
cp .env.example .env
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
```

### 3. Generate RSA Keys (for RS256 JWT Auth)
GrabMySeat uses asymmetric RSA-2048 keys for JWT token signing:
```bash
mkdir -p keys
openssl genrsa -out keys/private.pem 2048
openssl rsa -in keys/private.pem -pubout -out keys/public.pem
```

### 4. Start Infrastructure via Docker
Spin up MySQL 8 and Apache Kafka on isolated networks:
```bash
docker compose up -d mysql kafka
```

Verify that the MySQL event scheduler is enabled:
```bash
docker compose exec mysql mysql -uroot -pgms_dev_root_change_me -e "SHOW VARIABLES LIKE 'event_scheduler';"
```

### 5. Apply Database Migrations & Seeds
Execute the SQL migrations, role grants, and seed data:
```bash
# In Git Bash or Linux:
bash db/apply.sh

# Or directly through MySQL container:
docker compose exec -T mysql mysql -uroot -pgms_dev_root_change_me grabmyseat < db/migrations/0001_schema.sql
docker compose exec -T mysql mysql -uroot -pgms_dev_root_change_me grabmyseat < db/migrations/0002_views.sql
docker compose exec -T mysql mysql -uroot -pgms_dev_root_change_me grabmyseat < db/migrations/0003_procedures.sql
docker compose exec -T mysql mysql -uroot -pgms_dev_root_change_me grabmyseat < db/migrations/0004_triggers.sql
docker compose exec -T mysql mysql -uroot -pgms_dev_root_change_me grabmyseat < db/migrations/0005_advanced_features.sql
docker compose exec -T mysql mysql -uroot -pgms_dev_root_change_me grabmyseat < db/security.sql
docker compose exec -T mysql mysql -uroot -pgms_dev_root_change_me grabmyseat < db/seed/real_imdb_data.sql
```

### 6. Run the Application
You can run the entire workspace using Turborepo or launch each service independently:

```bash
# Install root monorepo dependencies
npm install

# Option A: Run everything with Turborepo
npm run dev

# Option B: Run services individually
# Terminal 1 (Backend API):
cd apps/api
go run ./cmd/api

# Terminal 2 (Frontend Client):
cd apps/web
npm install
npm run dev
```

Visit the application at:
- **Frontend Web UI**: `http://localhost:5173`
- **Go Backend API**: `http://localhost:8080` (Healthcheck: `http://localhost:8080/healthz`)

### 7. Verify the workspace

Run the checks that do not require a live MySQL or Kafka instance:

```bash
# Frontend
cd apps/web
npm test -- --runInBand
npm run build

# Backend
cd ../api
gofmt -l .
go vet ./...
go test ./...
```

The full frontend suite includes the login/session regressions. Database-backed
integration checks require the Docker services and credentials configured in
`apps/api/.env`.

---

## 📊 Database Schema & Relational Design

The database schema is designed according to **3NF / BCNF** principles, balancing strict relational normalization with strategic snapshot denormalization where business history demands it.

```mermaid
erDiagram
    USERS ||--o{ BOOKINGS : places
    USERS ||--o{ REVIEWS : writes
    THEATRES ||--|{ SCREENS : contains
    SCREENS ||--|{ SEATS : has
    MOVIES ||--o{ SHOWS : features
    SCREENS ||--o{ SHOWS : hosts
    SHOWS ||--|{ SHOW_SEATS : generates
    SEATS ||--o{ SHOW_SEATS : references
    BOOKINGS ||--|{ BOOKING_SEATS : includes
    SHOW_SEATS ||--o{ BOOKING_SEATS : reserves
    BOOKINGS ||--|| PAYMENTS : settles
    COUPONS ||--o{ BOOKINGS : discounts
```

### Key Tables & Invariants

| Table | Purpose | Notable Constraints |
| :--- | :--- | :--- |
| `users` | Customer & admin credentials | `email UNIQUE`, `role ENUM('CUSTOMER', 'ADMIN')`, bcrypt password hash |
| `movies` | Film metadata, censor ratings, runtime | `duration_minutes > 0`, `rating BETWEEN 0 AND 10` |
| `theatres` | Physical cinema properties | `city_id` FK, Geo-coordinates, active status |
| `screens` | Individual auditoriums | `tier_type ENUM('IMAX', '4DX', 'ATMOS', 'STANDARD')` |
| `seats` | Static physical chair layout | `row_label`, `seat_number`, `tier_id` (`VIP`, `PREMIUM`, `EXECUTIVE`) |
| `shows` | Movie screening schedules | `start_time < end_time`, screen collision check |
| `show_seats` | Dynamic per-show seat states | `status ENUM('AVAILABLE', 'LOCKED', 'BOOKED')`, `locked_until` |
| `bookings` | Customer ticket transactions | `status ENUM('PENDING', 'CONFIRMED', 'CANCELLED')`, snapshot `total_amount` |
| `payments` | Settlement transactions | `amount_paise`, idempotency key, gateway transaction ID |
| `audit_log` | Security & transaction event trail | Immutable append-only log with triggering user & timestamp |

### Deliberate DBA Trade-Offs

1. **Snapshot Denormalization in `bookings.total_amount`**:
   - Ticket prices change over time due to inflation, weekends, and surge pricing. Storing the evaluated total amount on the booking row preserves the historical invoice value regardless of future base price edits.
2. **`show_seats` Pre-Generation**:
   - Rather than calculating seat availability via expensive table joins on the fly during ticket rushes, `show_seats` rows are instantiated at show creation time. This transforms seat checks into fast single-row index lookups (`WHERE show_id = ? AND seat_id = ?`).

---

## 🎓 DBMS Viva Defense Guide

Here is a quick reference for viva questions and how GrabMySeat directly addresses each topic:

<details>
<summary><b>1. How do you prevent two users from booking the same seat simultaneously?</b></summary>

> **Answer:**
> We use **pessimistic locking** at the database level inside `sp_lock_seats`. The procedure opens an atomic transaction and executes:
> ```sql
> SELECT status, locked_until FROM show_seats 
> WHERE show_id = p_show_id AND seat_id IN (...) 
> FOR UPDATE;
> ```
> This acquires an exclusive row-level lock (`X-lock`). If any seat is already `BOOKED` or has an active `LOCKED` lease (`locked_until > NOW()`), the procedure raises error `45000` and issues a `ROLLBACK`. If valid, the seats are marked `LOCKED` with `locked_until = NOW() + INTERVAL 10 MINUTE` and committed within milliseconds.
</details>

<details>
<summary><b>2. Why did you choose raw SQL with sqlx instead of an ORM like GORM?</b></summary>

> **Answer:**
> 1. **Academic transparency**: ORMs obscure the generated SQL behind abstraction layers. With `sqlx`, every query is visible in `queries.sql` and easily inspected.
> 2. **Security**: We use server-side prepared statements (`PREPARE`), ensuring that user inputs are passed as parameters rather than concatenated into SQL strings, preventing SQL injection by structure.
> 3. **Performance**: No reflection overhead, and full control over database execution plans and connection pooling.
</details>

<details>
<summary><b>3. What happens if a user locks a seat and closes their browser tab?</b></summary>

> **Answer:**
> The seat is never permanently stuck. The MySQL **Event Scheduler** runs an automated recurring background task (`ev_release_expired_locks`) every 60 seconds:
> ```sql
> UPDATE show_seats 
> SET status = 'AVAILABLE', locked_by_user_id = NULL, locked_until = NULL 
> WHERE status = 'LOCKED' AND locked_until < NOW();
> ```
> In addition, any subsequent read query on show seats treats expired locks as `AVAILABLE` via our `v_show_seat_matrix` view, ensuring immediate availability even before the scheduled event runs.
</details>

<details>
<summary><b>4. How is least-privilege security enforced between Admins and Customers?</b></summary>

> **Answer:**
> Authorization is enforced by **MySQL Data Control Language (DCL)**, not by application-level code. The Go API maintains two distinct connection pools:
> - `gms_customer`: Has read privileges on public views and `EXECUTE` privileges on secure `SQL SECURITY DEFINER` procedures. It has zero `INSERT/UPDATE/DELETE` grants on sensitive tables.
> - `gms_admin`: Has management grants on the catalogue and reporting views.
> The JWT token's verified role selects which pool handles the request. If a customer tries to bypass the API and write to the database, MySQL returns native error `1044 (Access Denied)`.
</details>

<details>
<summary><b>5. How is the database protected against catastrophic failure and data corruption?</b></summary>

> **Answer:**
> We employ a two-tiered disaster recovery strategy:
> 1. **Automated Logical Backups**: Daily consistent snapshots using `mysqldump` with `--single-transaction` (for non-blocking InnoDB snapshots) and `--master-data=2`.
> 2. **Point-In-Time Recovery (PITR)**: MySQL binary logging is configured in `ROW` format (`log-bin`). The `scripts/pitr-restore.sh` drill replays binary log events up to any designated timestamp or transaction position, guaranteeing zero data loss.
</details>

---

## 🎨 UI Showcase

<div align="center">

| Homepage & Movie Catalog | Seat Matrix & Live Selection |
| :---: | :---: |
| <img src="apps/web/src/Screenshots/Home.png" width="400px"/> | <img src="apps/web/src/Screenshots/Movie.png" width="400px"/> |

| Secure Authentication | Payment & Settlement Modal |
| :---: | :---: |
| <img src="apps/web/src/Screenshots/SignIn.png" width="400px"/> | <img src="apps/web/src/Screenshots/Payment.png" width="400px"/> |

</div>

---

## 🤝 Contributing & License

Contributions, issues, and feature requests are welcome. Feel free to check the [issues page](https://github.com/ZoroNewbie00/GrabMySeat/issues).

Distributed under the **MIT License**. See `LICENSE` for more information.

<div align="center">
<sub>Built with precision for DBMS Mini Project Excellence.</sub>
</div>
