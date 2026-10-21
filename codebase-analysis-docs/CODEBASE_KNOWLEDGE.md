# GrabMySeat — Complete Codebase Knowledge Document

> **Generated**: 2026-10-20  
> **Purpose**: Self-contained reference for any developer or LLM to implement features, fix bugs, or refactor safely.  
> **Repository Root**: `. (Repository Root)`

---

## Table of Contents

1. [High-Level Overview](#1-high-level-overview)
2. [System Architecture](#2-system-architecture)
3. [Project Structure](#3-project-structure)
4. [Database Schema & Design](#4-database-schema--design)
5. [Backend Deep Dive (Go + Gin)](#5-backend-deep-dive-go--gin)
6. [Frontend Deep Dive (React SPA)](#6-frontend-deep-dive-react-spa)
7. [Feature-by-Feature Analysis](#7-feature-by-feature-analysis)
8. [Cross-Cutting Concerns](#8-cross-cutting-concerns)
9. [Things You Must Know Before Changing Code](#9-things-you-must-know-before-changing-code)
10. [Technical Reference & Glossary](#10-technical-reference--glossary)
11. [API Reference](#11-api-reference)
12. [Known Gaps & Unverified Paths](#12-known-gaps--unverified-paths)

---

## 1. High-Level Overview

### What Is GrabMySeat?

GrabMySeat is a **cinema seat-booking system** built as a DBMS mini-project. Its primary purpose is to demonstrate:

- **Transaction control**: Atomic seat locking, booking, and cancellation with deadlock handling
- **Row-level locking**: `SELECT ... FOR UPDATE` in consistent id order to prevent deadlocks
- **Least-privilege access control**: Two MySQL accounts (`gms_customer`, `gms_admin`) enforced by MySQL grants, not application `if` statements
- **Normalisation and referential integrity**: 25+ tables with CHECK constraints, foreign keys, and unique indexes

It is a **teaching repository first** — design explanations matter as much as working code.

### Business Domain

A cinema ticketing platform where:
- **Customers** browse movies/shows, select seats, lock them for 10 minutes, pay (mock), receive e-tickets, leave reviews, join waitlists for sold-out shows, and order food
- **Admins** manage the catalogue (cities, theatres, movies, shows, food, coupons), generate show schedules, view revenue/analytics reports, scan tickets at the door, and monitor system integrity

### Tech Stack

| Layer | Technology | Version |
|-------|-----------|---------|
| Frontend | React 18 + react-scripts (CRA) + Tailwind CSS 3.4 | — |
| Backend | Go + Gin 1.10 + sqlx 1.4 + golang-jwt/v5 | Go 1.24 |
| Database | MySQL 8.0.40, InnoDB, `REPEATABLE READ` | — |
| Messaging | Apache Kafka 3.8 (KRaft, single node) | — |
| Infra | Docker Compose, Turborepo monorepo | — |
| Auth | RS256 JWT access tokens + HttpOnly refresh cookies + bcrypt cost 12 | — |

### Supplemental Assets & Artifacts

All detailed schemas, ER diagrams, and flowcharts are stored in [codebase-analysis-docs/assets/](assets/):
- **System Architecture**: [ssets/system_architecture.mermaid](assets/system_architecture.mermaid)
- **Network Topology**: [ssets/network_topology.mermaid](assets/network_topology.mermaid)
- **Entity Relationship Model**: [ssets/er_diagram.mermaid](assets/er_diagram.mermaid)
- **Seat Locking Sequence**: [ssets/seat_locking_sequence.mermaid](assets/seat_locking_sequence.mermaid)
- **Dual-Pool Security Matrix**: [ssets/dual_pool_matrix.md](assets/dual_pool_matrix.md)
- **Database Schema Dictionary**: [ssets/database_schema_dictionary.md](assets/database_schema_dictionary.md)

### Monorepo Layout

The project uses **npm workspaces + Turborepo** for orchestration:

- `apps/api` — Go backend (standalone Go module, not an npm package)
- `apps/web` — React SPA (`@grabmyseat/web`)
- `packages/config` — Shared configuration package

Root `turbo.json` defines `build`, `test`, `dev`, `lint`, `clean` pipelines.

---

## 2. System Architecture

### Data Flow Diagram

```mermaid
graph LR
    Browser["Browser (React SPA)"]
    Vite["Dev Server :5173"]
    Gin["Go/Gin API :8080"]
    MySQL["MySQL 8 :3306"]
    Kafka["Kafka :9092"]
    SSE["SSE Hub (in-process)"]

    Browser --> Vite --> Gin
    Gin --> MySQL
    Gin --> Kafka
    Gin --> SSE
    SSE -->|EventSource| Browser
```

### Network Topology (Docker Compose)

```mermaid
graph TB
    subgraph "gms-data (internal network)"
        MySQL["gms-mysql"]
        Kafka["gms-kafka"]
    end
    subgraph "gms-edge (bridge)"
        Backend["gms-backend"]
        Frontend["gms-frontend"]
    end
    Backend --> MySQL
    Backend --> Kafka
    Frontend --> Backend
```

- **gms-data**: Internal network. MySQL and Kafka have no internet route.
- **gms-edge**: Bridge network for app containers. Backend joins both networks.
- **Isolation**: MySQL is unreachable from the internet; published ports are loopback-only.

### Dual-Pool Architecture

The backbone security mechanism: **one schema, two MySQL accounts, two connection pools**.

```
JWT claim "role"
  └─→ database.PoolForRole()
        ├─ "CUSTOMER" → gms_customer pool (views + EXECUTE on DEFINER procedures)
        └─ "ADMIN"    → gms_admin pool (catalogue DML + read-only history)
```

- `gms_customer`: Has SELECT on DEFINER views only. Zero base-table grants. All writes go through stored procedures. Cannot see `users.password_hash`.
- `gms_admin`: Inherits customer role plus catalogue ownership (SELECT/INSERT/UPDATE — no DELETE, soft-delete via `is_active`), operational tables read-only, plus admin-only procedures.
- **Enforcement**: MySQL error **1044** (access denied) is the production mechanism. A Go bug cannot escalate a customer to admin.

File: [`apps/api/internal/database/pools.go`](../apps/api/internal/database/pools.go)

---

## 3. Project Structure

```
GrabMySeat/
├── apps/
│   ├── api/                          # Go + Gin REST backend
│   │   ├── cmd/api/main.go           # Entrypoint — deliberate boot order
│   │   ├── internal/
│   │   │   ├── auth/                 # RS256 JWT + bcrypt password
│   │   │   ├── config/              # Env → validated Config struct
│   │   │   ├── database/            # Dual sqlx pools + session verification
│   │   │   ├── dberr/               # MySQL error → HTTP status taxonomy
│   │   │   ├── handlers/            # HTTP layer: routing, request/response
│   │   │   ├── kafka/               # Kafka producer (seat/booking events)
│   │   │   ├── middleware/          # RequestID, logging, security, CORS, rate limit
│   │   │   ├── models/             # Principal, Amount, DTOs
│   │   │   ├── repository/         # Prepared statements + SQL catalog
│   │   │   ├── sqllog/             # Dev SQL Inspector logging
│   │   │   ├── sse/                # In-process SSE fan-out hub
│   │   │   └── totp/               # 2FA TOTP support
│   │   ├── go.mod / go.sum
│   │   └── Dockerfile
│   └── web/                         # React 18 + Tailwind SPA
│       ├── src/
│       │   ├── App.js               # Route table
│       │   ├── components/          # UI components (13 directories)
│       │   ├── context/             # Auth, Hold, Movie contexts
│       │   ├── hooks/               # useSeatStream, useCountdown, useSeats
│       │   ├── lib/                 # HTTP client, money, time, validation, search
│       │   ├── pages/               # Home, Movie, Bookings, Admin, 404, Legal
│       │   └── services/            # API service wrappers
│       ├── tailwind.config.js
│       └── package.json
├── db/
│   ├── bootstrap.sql                # Schema creation + root setup
│   ├── security.sql                 # Role/grant definitions (customer + admin)
│   ├── migrations/
│   │   ├── 0001_schema.sql          # 25+ tables with CHECK constraints
│   │   ├── 0002_views.sql           # 14 DEFINER views
│   │   ├── 0003_procedures.sql      # ~40 stored procedures & functions
│   │   ├── 0004_triggers.sql        # Audit, immutability, validation triggers
│   │   ├── 0005_advanced_features.sql # Loyalty, surge pricing, daily summary
│   │   └── 0006_fix_lock_seat_id_namespace.sql
│   ├── seed/                        # Demo data
│   └── tests/                       # SQL verification scripts
├── docs/
│   ├── DESIGN_SYSTEM.md             # Normative UI specification
│   ├── GRABMYSEAT_DBA_EXECUTION_PROMPT.md  # Authoritative DB spec
│   ├── GRABMYSEAT_GO_BACKEND_EXECUTION_PROMPT.md
│   ├── GrabMySeat_DBMS_Mini_Project_Plan.md # Blueprint
│   └── LOCAL_INFRASTRUCTURE.md      # Network isolation, backup, PITR
├── scripts/
│   ├── backup-mysqldump.sh          # Logical backup
│   └── pitr-restore.sh              # Binary-log point-in-time recovery
├── docker-compose.yml               # MySQL + Kafka + app containers
├── turbo.json                       # Turborepo pipeline
└── package.json                     # Monorepo workspaces
```

---

## 4. Database Schema & Design

### Entity-Relationship Diagram

```mermaid
erDiagram
    users ||--o{ bookings : "places"
    users ||--o{ refresh_tokens : "has"
    users ||--o{ reviews : "writes"
    users ||--o{ waitlist : "joins"
    users ||--o{ notifications : "receives"

    cities ||--o{ theatres : "contains"
    theatres ||--o{ screens : "has"
    screens ||--o{ seats : "contains"
    seats }o--|| seat_tiers : "has tier"

    movies ||--o{ shows : "screened in"
    movies ||--o{ movie_genres : "tagged"
    movies ||--o{ movie_cast : "cast"
    movies ||--o{ reviews : "reviewed"
    genres ||--o{ movie_genres : "tags"

    screens ||--o{ shows : "hosts"
    shows ||--o{ show_seats : "inventory"
    seats ||--o{ show_seats : "template"

    bookings ||--o{ booking_seats : "reserves"
    bookings ||--o{ booking_food : "includes"
    bookings ||--o{ payments : "paid by"
    bookings ||--o{ cancellations : "cancelled"

    show_seats ||--o{ booking_seats : "booked"
    coupons ||--o{ coupon_redemptions : "redeemed"
    food_items ||--o{ booking_food : "ordered"
```

### Core Tables (25+)

**File**: [`db/migrations/0001_schema.sql`](../db/migrations/0001_schema.sql)

| Table | Purpose | Key Design Decision |
|-------|---------|-------------------|
| `users` | Identity + bcrypt hash | Email unique, role ENUM('ADMIN','CUSTOMER'), password never plaintext |
| `refresh_tokens` | JWT refresh family rotation | `family_id` for family-based revocation; reuse detection |
| `settings` | Runtime config (e.g., `lock_minutes=10`) | Data, not code — demo can change lock window with one UPDATE |
| `cities` / `theatres` / `screens` / `seats` | Venue catalogue | Soft-delete via `is_active`; `screens.total_seats` verified by `sp_check_integrity` |
| `seat_tiers` | Pricing tiers (Silver, Gold, Platinum) | `price_multiplier` applied at show generation time |
| `movies` | Film catalogue | `tmdb_id` for external API; `is_active` for soft delete |
| `pricing_rules` | Day-type × time-band price matrix | WEEKDAY/WEEKEND/HOLIDAY × MORNING/AFTERNOON/EVENING/NIGHT |
| `holidays` | Calendar for HOLIDAY pricing | Data-driven, not hardcoded |
| `shows` | Scheduled screenings | `end_datetime` is a GENERATED column; unique on (screen, datetime) |
| `show_seats` | Per-show seat inventory | **Price is a snapshot** frozen at generation — never recomputed. Status: AVAILABLE/LOCKED/BOOKED |
| `bookings` | Reservations | `pending_key` VIRTUAL column: `uq_one_pending` enforces at most ONE pending booking per user per show |
| `booking_seats` | Many-to-many: booking ↔ show_seat | `price_paid` is a snapshot |
| `payments` | **Append-only ledger** | Triggers block UPDATE/DELETE; refund = new row with status REFUNDED |
| `cancellations` | Cancellation records | `refund_amount` computed by `fn_refund_amount` (time-based bands) |
| `coupons` | Discount codes | `ck_coupon_uses CHECK (used_count <= max_uses)` — race-proof cap |
| `coupon_redemptions` | Per-user coupon usage | PK (coupon_id, user_id) — one use per user |
| `food_items` / `booking_food` | Concession orders | `unit_price` snapshot prevents retroactive price changes |
| `waitlist` | Sold-out show queue | Unique per (show, user); status WAITING/NOTIFIED |
| `notifications` | In-app bell | Type + message, user-scoped |
| `reviews` | Movie ratings 1-10 | Unique per (user, movie); trigger requires a confirmed booking |
| `audit_log` | **Append-only** audit trail | No FK on `changed_by`/`entity_id` — survives row deletion |
| `idempotency_keys` | Payment replay protection | PK (idem_key, user_id); stores response for replay |

### Views (14 DEFINER views)

**File**: [`db/migrations/0002_views.sql`](../db/migrations/0002_views.sql)

All views use `SQL SECURITY DEFINER` — the caller needs SELECT on the **view** only; the definer's rights read base tables. This is how customers see data without base-table grants.

| View | Purpose | Key Detail |
|------|---------|-----------|
| `v_seat_status` | Real-time seat status | **Expired locks read as AVAILABLE at query time** — before the sweep event cleans them |
| `v_seat_map` | Seat map with geometry/tier | Joins v_seat_status + seats + seat_tiers |
| `v_show_availability` | Show list with live counts | Uses LATERAL join for per-show seat counting |
| `v_show_header` | Show metadata above seat map | Joins shows + movies + screens + theatres + cities |
| `v_movies_public` | Active movie catalogue | Subquery-aggregated genres and languages |
| `v_reviews_public` | Reviews with display name | Never exposes email or password hash |
| `v_movie_ratings` | Average rating per movie | LEFT JOIN so movies with zero reviews still appear |

### Stored Procedures (~40)

**File**: [`db/migrations/0003_procedures.sql`](../db/migrations/0003_procedures.sql)

Key procedures:

| Procedure | What It Does | Security / Concurrency Notes |
|-----------|-------------|------------------------------|
| `sp_lock_seats` | Lock seats for a customer | Locks rows FOR UPDATE **in ascending id order** (deadlock prevention); enforces 10-seat cap; creates PENDING booking; computes `total_amount` from `show_seats.price` |
| `sp_confirm_booking` | Mock payment + booking confirmation | Applies coupon discount server-side; creates payment record; updates booking status to CONFIRMED |
| `sp_cancel_booking` | Cancel + compute refund | Calls `fn_refund_amount` for time-based refund bands; updates seat status back to AVAILABLE |
| `sp_release_my_lock` | Abandon checkout | Matches on (booking_id, user_id) — cannot release someone else's lock |
| `sp_register_user` | Create customer account | Hard-codes CUSTOMER role — request body cannot escalate |
| `sp_get_user_for_login` | Fetch credentials for bcrypt compare | Returns hash; Go compares; DEFINER runs with elevated rights |
| `sp_generate_shows` | Bulk-create shows + seat inventory | Admin only; creates show_seats with price snapshot |
| `sp_check_integrity` | Verify data consistency | Checks seat counts, booking totals, status invariants |
| `fn_calculate_price` | Dynamic pricing | base_price × tier_multiplier × pricing_rule_multiplier (holiday-aware) |
| `fn_refund_amount` | Time-based refund bands | >48h: 100%, 24-48h: 75%, 12-24h: 50%, <12h: 0% |

### Triggers

**File**: [`db/migrations/0004_triggers.sql`](../db/migrations/0004_triggers.sql)

| Trigger | Table | Purpose |
|---------|-------|---------|
| `trg_payments_no_update` | payments | Block UPDATE — payments are append-only |
| `trg_payments_no_delete` | payments | Block DELETE — ledger immutability |
| `trg_audit_no_update` | audit_log | Block UPDATE — audit trail immutability |
| `trg_audit_no_delete` | audit_log | Block DELETE |
| `trg_review_requires_booking` | reviews | Only allow review if user has a CONFIRMED booking for that movie |
| `trg_booking_audit` | bookings | Auto-log status changes to audit_log |
| `trg_seat_lock_cap` | show_seats | Enforce max 10 locked seats per user per show |

### MySQL Event

- `ev_release_expired_locks`: Runs every minute, sweeps LOCKED seats where `locked_until < NOW()`, sets status back to AVAILABLE. **Requires `event_scheduler = ON`** (set via command line flag in docker-compose.yml).

### Security Grants

**File**: [`db/security.sql`](../db/security.sql)

- `gms_customer_role`: SELECT on 10 DEFINER views + EXECUTE on ~30 customer procedures
- `gms_admin_role`: Inherits customer_role + SELECT/INSERT/UPDATE on catalogue tables (no DELETE) + SELECT on operational tables + EXECUTE on admin procedures
- Column-level grant: `UPDATE (checked_in)` on bookings for door scanner

---

## 5. Backend Deep Dive (Go + Gin)

### Boot Sequence

**File**: [`apps/api/cmd/api/main.go`](../apps/api/cmd/api/main.go)

The startup order is deliberate and fail-fast:

1. **Config loaded** from env vars — missing key = crash immediately
2. **Both MySQL pools opened** with session settings verification (timezone, lock_wait_timeout, strict mode)
3. **All SQL statements PREPAREd** on their respective pools — bad SQL = boot failure
4. **JWT key material loaded** from disk (RS256 keypair)
5. **SSE Hub created** with connection caps
6. **HTTP listener opened** — only after everything above succeeds

### Package Dependency Graph

```mermaid
graph TD
    main["cmd/api/main.go"]
    config["config"]
    auth["auth"]
    database["database"]
    handlers["handlers"]
    middleware["middleware"]
    models["models"]
    repository["repository"]
    dberr["dberr"]
    sse["sse"]
    kafka["kafka"]
    sqllog["sqllog"]
    totp["totp"]

    main --> config
    main --> auth
    main --> database
    main --> handlers
    main --> repository
    main --> sse

    handlers --> auth
    handlers --> config
    handlers --> database
    handlers --> dberr
    handlers --> models
    handlers --> repository
    handlers --> sse

    repository --> sqllog
    repository --> models
    database --> config
    database --> models
    auth --> config
    auth --> models
    middleware --> models
```

### Key Packages

#### `config` — Environment Configuration

**File**: [`apps/api/internal/config/config.go`](../apps/api/internal/config/config.go)

Loads from environment variables. Fails fast on missing/invalid values. Has `Redacted()` method to log config without exposing secrets.

Key settings:
- `DB_CUSTOMER_DSN` / `DB_ADMIN_DSN` — MySQL DSNs for dual pools
- `JWT_PUBLIC_KEY_PATH` / `JWT_PRIVATE_KEY_PATH` — RSA key file paths
- `LOCK_MINUTES` — Seat hold duration (default 10)
- `DB_SESSION_TIME_ZONE` — Must match MySQL server zone (`+05:30`)
- `DB_LOCK_WAIT_TIMEOUT_SECONDS` — InnoDB lock wait (default 15s)

#### `database` — Dual Pool Management

**File**: [`apps/api/internal/database/pools.go`](../apps/api/internal/database/pools.go)

- `Open()` — Dials both identities, verifies session settings, fails if either is wrong
- `PoolFor(ctx)` — **Single role-to-pool mapping**. Reads role from verified JWT in context. Returns admin pool ONLY for `RoleAdmin`.
- `CustomerPool()` — Exported only for auth handlers (no token yet). Handlers must not use this.
- Session verification checks: timezone, `innodb_lock_wait_timeout`, `STRICT_TRANS_TABLES`

#### `auth` — JWT + Password

**File**: [`apps/api/internal/auth/jwt.go`](../apps/api/internal/auth/jwt.go)

- **RS256 only** — Algorithm pinned, not configurable. Prevents alg=none and HS256/RS256 confusion attacks.
- `WithValidMethods([]string{"RS256"})` — Closes both attack vectors
- Claims carry: `role`, `name`, `email` (display only), standard registered claims
- `IssueWithProfile()` — Signs access token with 15-min TTL
- `Verify()` — Validates signature, expiry, issuer, audience, and role membership
- Password: bcrypt cost 12, min 10 chars

**File**: [`apps/api/internal/auth/password.go`](../apps/api/internal/auth/password.go)

- Email-aware password policy (reject password containing email)
- Constant-time comparison for timing attack prevention

#### `dberr` — Error Taxonomy

**File**: [`apps/api/internal/dberr/dberr.go`](../apps/api/internal/dberr/dberr.go)

**The single translation point** between Go errors, MySQL errors, and HTTP responses.

| MySQL Error | HTTP Status | Error Code | Meaning |
|-------------|-----------|-----------|---------|
| 1062 (duplicate) | 409 | `DUPLICATE` | Duplicate entry |
| 1044 (access denied) | 403 | `FORBIDDEN` | Wrong pool for role |
| 1205 (lock wait timeout) | 409 | `RETRY` | Row contention |
| 1213 (deadlock) | 409 | `RETRY` | Deadlock detected |
| 1644 (SIGNAL 45000) | varies | parsed from message | Stored procedure validation |
| `sql.ErrNoRows` | 404 | `NOT_FOUND` | Row not found / not yours |
| context.DeadlineExceeded | 504 | `TIMEOUT` | Query timeout |

Key rule: **A client never receives raw MySQL text, SQL, or a stack trace.** The cause is logged server-side with the correlation ID.

#### `repository` — SQL Catalog + Prepared Statements

**File**: [`apps/api/internal/repository/statements.go`](../apps/api/internal/repository/statements.go)

- All SQL lives in `queries.sql` (embedded with `go:embed`)
- Every statement is PREPAREd at startup — no runtime query building
- Statements are scoped: `customer` or `admin`. Each pool prepares only its own scope.
- A `no-params:` marker exempts public reads from the "must bind a parameter" rule
- Ownership: user-scoped reads always include `AND user_id = ?` from the verified token

**Files**: 
- [`apps/api/internal/repository/customer.go`](../apps/api/internal/repository/customer.go) — Customer repository (33K)
- [`apps/api/internal/repository/admin.go`](../apps/api/internal/repository/admin.go) — Admin repository
- [`apps/api/internal/repository/transaction.go`](../apps/api/internal/repository/transaction.go) — `InTx()` and `WithRetry()` helpers

#### `handlers` — HTTP Layer

**File**: [`apps/api/internal/handlers/handlers.go`](../apps/api/internal/handlers/handlers.go)

Four strict rules the handlers obey:
1. User ID comes from `auth.MustPrincipal(c)` only — never from path/body/query
2. Request bodies decoded with `DisallowUnknownFields` — unknown fields = 400
3. No handler builds SQL, opens a connection, or chooses a pool
4. All errors go through `fail()` — consistent JSON shape, no MySQL text leaks

**File**: [`apps/api/internal/handlers/router.go`](../apps/api/internal/handlers/router.go) — Complete route table

#### `sse` — Server-Sent Events Hub

**File**: [`apps/api/internal/sse/hub.go`](../apps/api/internal/sse/hub.go)

- In-process fan-out for real-time seat updates
- **Publish never blocks** — full subscriber buffer drops events (browser detects gap via monotonic ID and refetches)
- Per-show history for Last-Event-ID reconnection
- Events carry **seat status only** — no user ID, no price. Stream is public.
- Connection caps: per-client and global limits

#### `middleware` — Cross-Cutting Concerns

**File**: [`apps/api/internal/middleware/security.go`](../apps/api/internal/middleware/security.go)

| Middleware | Purpose |
|-----------|---------|
| `RequestID()` | Assigns correlation ID (honours inbound X-Request-ID, sanitized) |
| `Recovery()` | Panic recovery with structured logging |
| `Logger()` | Request access logging |
| `SecureHeaders()` | X-Content-Type-Options, X-Frame-Options, CSP, HSTS |
| `CORS()` | Exact origin allowlist, credentials: true, exposed headers |
| `BodyLimit()` | Caps request body size |
| `RateLimit()` | Token-bucket per key (IP, user, etc.) |

---

## 6. Frontend Deep Dive (React SPA)

### Technology

- **React 18** with Create React App (react-scripts 5.0.1)
- **Tailwind CSS 3.4** for styling (no component library — hand-built design system)
- **React Router v6** for client-side routing
- **Axios-free**: Uses native `fetch` with a custom HTTP client
- **State**: React Context (Auth, Hold, Movie) — no Redux

### Route Table

**File**: [`apps/web/src/App.js`](../apps/web/src/App.js)

| Path | Component | Access |
|------|----------|--------|
| `/` | `HomePage` | Public |
| `/movie/:id` | `MoviePage` | Public (lock requires auth) |
| `/bookings` | `BookingsPage` | Authenticated |
| `/admin` | `AdminPage` | Admin only |
| `/legal/privacy` | `LegalPage` | Public |
| `/legal/terms` | `LegalPage` | Public |
| `*` | `404` | Public |

### Core Components

| Directory | Components | Purpose |
|-----------|-----------|---------|
| `Seats/` | Seat map grid | Interactive seat selection with real-time SSE updates |
| `PaymentModel/` | Payment modal | Mock payment UI with idempotency key |
| `HeroCarousel/` | Movie carousel | Homepage hero section |
| `Poster/` / `PosterSlider/` | Movie cards | Movie listing display |
| `MovieHero/` | Movie detail header | Show times, cast, reviews |
| `Navbar/` | Navigation | Auth state, search, navigation |
| `SQLInspector/` | SQL query viewer | Dev tool showing live SQL queries |
| `Modal/` | Reusable modal | Shared modal component |

### Key Hooks

**File**: [`apps/web/src/hooks/`](../apps/web/src/hooks)

| Hook | Purpose |
|------|---------|
| `useSeats` | Manages seat selection state, lock/unlock, seat map data |
| `useSeatStream` | EventSource SSE connection for real-time seat updates |
| `useCountdown` | Lock expiry countdown timer |

### HTTP Client

**File**: [`apps/web/src/lib/http/client.js`](../apps/web/src/lib/http/client.js)

- Access token stored **in-memory only** (never localStorage/sessionStorage)
- `credentials: "include"` on every request (refresh cookie is HttpOnly SameSite=Lax)
- **Single-flight refresh**: One shared promise for N concurrent 401s
- Server clock offset captured from `Date` header (for lock countdown accuracy)
- Idempotency-Key forwarding
- GET retry on 503 (up to 2 retries with backoff)

### Service Layer

**File**: [`apps/web/src/services/`](../apps/web/src/services)

| Service | API Routes Covered |
|---------|-------------------|
| `authService.js` | Login, register, refresh, logout, me |
| `seatService.js` | Lock, release, pending booking, SSE stream |
| `bookingService.js` | Bookings list, detail, confirm, cancel, food, refund preview |
| `adminService.js` | Analytics, reports, integrity, shows generation |
| `catalogService.js` | Admin CRUD for cities, theatres, movies, shows, coupons, food |
| `waitlistService.js` | Join, leave, list waitlist |
| `devService.js` | SQL log, grants (dev mode) |
| `loyaltyService.js` | Loyalty points |

### Auth Context

**File**: [`apps/web/src/context/Auth.context.jsx`](../apps/web/src/context/Auth.context.jsx)

Boot sequence:
1. Attempt `POST /api/auth/refresh` (HttpOnly cookie)
2. If successful, fetch `GET /api/auth/me` for full profile
3. If refresh fails, fall back to localStorage (Google OAuth)
4. Sets `user`, `isAuthenticated`, `isAdmin` state

---

## 7. Feature-by-Feature Analysis

### Feature 1: Seat Locking & Booking Flow

**Business Purpose**: Allow customers to temporarily reserve seats while completing payment, preventing double-booking.

**Flow**:
```
1. Browse → GET /api/shows/:id/seats (seat map)
2. Select → POST /api/shows/:id/lock (lock seats for 10 min)
3. Pay → POST /api/bookings/:id/confirm (mock payment)
4. Or abandon → DELETE /api/holds/:bookingID
5. Or timeout → ev_release_expired_locks (MySQL event, every 1 min)
```

**Key Files**:
- Handler: [`apps/api/internal/handlers/lock.go`](../apps/api/internal/handlers/lock.go)
- Handler: [`apps/api/internal/handlers/checkout.go`](../apps/api/internal/handlers/checkout.go)
- Repository: [`apps/api/internal/repository/customer.go`](../apps/api/internal/repository/customer.go)
- SQL: `sp_lock_seats`, `sp_confirm_booking`, `sp_release_my_lock`

**Concurrency Design**:
- Seats locked `FOR UPDATE` **in ascending show_seat_id order** — prevents deadlocks
- Deadlock (1213) or lock-wait timeout (1205) → retry exactly once via `WithRetry()`
- Second collision → 503 with code `RETRY`
- Seat held by another user → 409 with code `SEAT_UNAVAILABLE` and unavailable seat IDs
- `uq_one_pending` constraint: max one PENDING booking per user per show

**Price Integrity**:
- `show_seats.price` is a **snapshot** frozen when the show was generated
- `bookings.total_amount` is computed by the stored procedure from `show_seats.price`
- The request body carries only `seat_ids` — **never a price**
- Strict JSON binding rejects unknown fields (e.g., `"total"`)

**Idempotency**:
- Client sends `Idempotency-Key` header
- First request: claim key in `idempotency_keys`, execute, store response
- Replay: return stored response byte-for-byte with `Idempotent-Replay: true` header
- Same key + different body → 409 (different request, not a retry)

### Feature 2: Real-Time Seat Updates (SSE)

**Business Purpose**: Show seat availability changes live across all browsers viewing the same show.

**Entry Point**: `GET /api/shows/:id/seats/stream` (public, unauthenticated)

**Flow**:
1. Browser opens EventSource
2. Hub sends `hello` event with server time
3. On lock/release/booking/expiry, handler calls `hub.Publish(showID, ...)`
4. Hub fans out to all subscribers for that show
5. Browser receives `seat_update` event with changed seat IDs and statuses

**Key Files**:
- Handler: [`apps/api/internal/handlers/stream.go`](../apps/api/internal/handlers/stream.go)
- Hub: [`apps/api/internal/sse/hub.go`](../apps/api/internal/sse/hub.go)
- Hook: [`apps/web/src/hooks/useSeatStream.js`](../apps/web/src/hooks/useSeatStream.js)

**Design Decisions**:
- Publish happens **after commit** — avoids advertising seats a rollback takes back
- No user ID in events — stream is safe to be public
- Events carry monotonic ID — browser detects gaps and refetches full seat map
- Last-Event-ID reconnection supported via per-show history buffer

### Feature 3: Authentication & Session Management

**Business Purpose**: Secure user identity with JWT access tokens and refresh cookie rotation.

**Components**:
- `POST /api/auth/register` — Creates CUSTOMER account (role hardcoded in procedure)
- `POST /api/auth/login` — Returns access token + sets HttpOnly refresh cookie
- `POST /api/auth/refresh` — Rotates refresh token, returns new access token
- `POST /api/auth/logout` — Revokes refresh token family
- `GET /api/auth/me` — Profile from verified token
- `POST /api/auth/totp/setup|enable|disable` — 2FA TOTP
- `GET /api/auth/sessions` — List active sessions
- `DELETE /api/auth/sessions/:familyID` — Revoke specific session

**Token Lifecycle**:
- Access: RS256 JWT, 15-min TTL, in-memory only (frontend)
- Refresh: Opaque token, SHA-256 hashed in DB, family-based rotation
- Refresh reuse detection: if a used token is replayed, entire family is revoked

### Feature 4: Movie & Show Browsing

**Business Purpose**: Public catalogue browsing with search, filters, and show schedules.

**Routes**:
- `GET /api/movies` — Movie list with genres, languages
- `GET /api/movies/:id` — Movie detail with cast and average rating
- `GET /api/movies/:id/shows` — Shows for a movie
- `GET /api/movies/:id/reviews` — Public reviews
- `GET /api/shows` — All shows with availability counts
- `GET /api/shows/:id` — Show detail
- `GET /api/cities` — Active cities
- `GET /api/food` — Food menu

All read from DEFINER views — no base-table access needed.

### Feature 5: Booking Management

**Business Purpose**: View, cancel, and manage confirmed bookings.

**Routes**:
- `GET /api/bookings` — User's booking history
- `GET /api/bookings/:id` — Booking detail with seat lines and ticket code
- `POST /api/bookings/:id/cancel` — Cancel with time-based refund
- `GET /api/bookings/:id/refund-preview` — Preview refund amount before cancelling

**Refund Policy** (from `fn_refund_amount`):
- More than 48h before show: 100% refund
- 24-48h: 75%
- 12-24h: 50%
- Less than 12h: 0%

### Feature 6: Food Ordering

**Business Purpose**: Add concession items to a confirmed booking.

**Route**: `POST /api/bookings/:id/food`

- Body: `{ "item_id": N, "quantity": M }` — no price field
- Unit price from `food_items` table (server-side lookup)
- `booking_food.unit_price` is a snapshot — menu price changes don't affect past orders
- Quantity capped at 10 per item

### Feature 7: Reviews & Ratings

**Business Purpose**: Allow customers who attended a movie to rate and review it.

**Route**: `POST /api/movies/:id/reviews`

- Rating: 1-10 integer
- `trg_review_requires_booking` trigger: Must have a CONFIRMED booking for that movie
- One review per user per movie (unique constraint)

### Feature 8: Waitlist & Notifications

**Business Purpose**: Queue for sold-out shows; notify when seats become available.

**Routes**:
- `POST /api/shows/:id/waitlist` — Join (seats_wanted, tier_id)
- `GET /api/waitlist` — User's waitlist entries with queue position
- `DELETE /api/waitlist/:id` — Leave
- `GET /api/notifications` — User's notification bell
- `PATCH /api/notifications/:id/read` — Mark read

### Feature 9: Admin Dashboard

**Business Purpose**: Theatre operations: catalogue management, analytics, integrity monitoring.

**Route Groups**:

**Catalogue CRUD** (cities, theatres, movies, shows, coupons, food):
- GET (list), POST (create), PUT (update), DELETE (soft-retire via `is_active=0`)
- Admin role has INSERT/UPDATE but no DELETE grant — hard delete attempt = MySQL 1142

**Analytics** (read-only queries):
- `/analytics/top-movies` — Revenue by city (Q11)
- `/analytics/occupancy` — Show fill rate (Q13)
- `/analytics/occupancy/theatres` — Above-average theatres (Q6)
- `/analytics/coupons` — Coupon usage report (Q14)
- `/analytics/food` — Food popularity (Q19)
- `/analytics/refunds` — Cancellation summary (Q17)
- `/analytics/daily-summary` — Theatre daily revenue summary
- `/activity` — Recent booking activity timeline (Q18)
- `/alerts/no-shows` — Movies without scheduled shows (Q4)
- `/customers/inactive` — Users who never booked (Q8)

**Operations**:
- `POST /admin/shows/generate` — Bulk-create shows (sp_generate_shows)
- `POST /admin/reports/revenue` — Daily revenue report
- `GET /admin/integrity` — Run sp_check_integrity
- `GET /admin/audit` — View audit log
- `GET /admin/audit/verify` — Verify audit chain
- `POST /admin/tickets/scan` — Door scanner (updates `bookings.checked_in`)
- `POST /admin/reminders/send` — Send show reminders

### Feature 10: Loyalty Program

**Business Purpose**: Reward repeat customers with points.

- `sp_earn_loyalty_points` — On booking confirmation
- `sp_reverse_loyalty_points` — On cancellation
- `GET /api/loyalty` — Current balance via `v_loyalty_balance`
- `loyalty_ledger` table tracks point transactions

### Feature 11: Surge Pricing

**Business Purpose**: Increase prices when demand is high.

- Implemented in `0005_advanced_features.sql`
- `SurgeApplied` and `SurgeMultiplier` fields in `SeatMapResponse`
- Applied dynamically based on occupancy thresholds

### Feature 12: SQL Inspector (Dev Tool)

**Business Purpose**: Educational tool showing live SQL queries for the teaching context.

- `GET /api/dev/sql-log` — Recent SQL queries executed
- `GET /api/dev/grants` — Current user's MySQL grants
- `POST /api/dev/concurrency-test` — Trigger concurrent lock test
- Frontend: `SQLInspector` component rendered globally in App.js
- Controlled by `DEV_SQL_INSPECTOR` env var

---

## 8. Cross-Cutting Concerns

### Security

| Concern | Implementation |
|---------|---------------|
| **SQL Injection** | Structural: all SQL is PREPAREd; no runtime query building. Zero string concatenation paths. |
| **IDOR** | User ID from verified JWT only. Procedures match on `(entity_id, user_id)`. NotFound for "not yours". |
| **XSS** | JSON API (no HTML rendering). CSP: `default-src 'none'`. |
| **CSRF** | SameSite=Lax cookie + Bearer token. State-changing ops require JWT. |
| **Privilege Escalation** | MySQL grants enforce role boundaries. Application code is defense-in-depth only. |
| **Password Storage** | bcrypt cost 12. Min 10 chars. No plaintext anywhere. |
| **Token Security** | RS256 (pinned algorithm). Access: 15min, in-memory. Refresh: HttpOnly, family rotation, reuse detection. |
| **Rate Limiting** | Per-IP + per-email on login; per-user on seat lock; per-IP on public reads. |
| **Security Headers** | X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy, CSP, HSTS (TLS). |
| **Secret Handling** | Config.Redacted() for logging. No secrets in error messages. Env vars only. |
| **Timing Attacks** | Constant-time bcrypt comparison even for unknown emails. |

### Error Handling

All errors flow through `dberr.From()` → `handler.fail()`:
- MySQL errors mapped to HTTP status + stable error code
- SIGNAL SQLSTATE '45000' from procedures → parsed into structured error
- Go errors wrapped with context
- Cause logged server-side with correlation ID
- Client receives: `{ "error": "human message", "code": "MACHINE_CODE", "request_id": "..." }`

### Logging

- JSON structured logging via `slog`
- Request correlation ID propagated via context
- Access logging middleware
- Slow query log in MySQL (> 0.5s)

### Observability

- `/healthz` — Liveness (process up, no DB check)
- `/readyz` — Readiness (both pools must answer)
- Pool stats exposed in readiness payload
- SSE stream stats: `GET /api/shows/:id/seats/stream/stats`

### Backup & Recovery

- `scripts/backup-mysqldump.sh` — Logical backup with `--single-transaction`
- `scripts/pitr-restore.sh` — Binary-log point-in-time recovery
- Binary logs on separate Docker volume (survive `docker compose down`)
- 7-day retention window (`binlog-expire-logs-seconds=604800`)
- **Neither script has been run against a live database** — documented as unverified

---

## 9. Things You Must Know Before Changing Code

### Critical Gotchas

1. **`event_scheduler = ON` is required.** Without it, expired seat locks never release. Set via MySQL command-line flag in docker-compose.yml, but `SET GLOBAL event_scheduler = ON` is lost on restart. Always verify: `SHOW VARIABLES LIKE 'event_scheduler'`.

2. **Price is NEVER from the client.** The request body for locking carries only `seat_ids`. The price comes from `show_seats.price` (frozen at show generation). `bookings.total_amount` is computed by the stored procedure. Strict JSON binding rejects unknown fields like `"total"` or `"price"`.

3. **Two pools are not interchangeable.** A statement prepared as `gms_admin` cannot execute as `gms_customer`. The pools prepare disjoint statement sets. Using the wrong pool produces MySQL 1044 (access denied) by design.

4. **Migrations are forward-only.** No `DROP TABLE` / `TRUNCATE` / `DROP DATABASE` in `db/migrations/`. The guardrail plugin blocks it. Teardown belongs in `db/teardown/`.

5. **`v_seat_status` evaluates expiry at read time.** A lapsed lock reads as AVAILABLE even before the sweep event runs. This is deliberate — the view is the source of truth, the event is cleanup.

6. **Lock order matters.** `sp_lock_seats` locks rows in ascending `show_seat_id` order. Changing this order introduces deadlock risk.

7. **The `pending_key` virtual column trick.** `bookings.pending_key` is `IF(status='PENDING', 1, NULL)`. Combined with `UNIQUE KEY uq_one_pending (user_id, show_id, pending_key)`, NULLs never collide, so only ONE pending booking per user per show is allowed. Non-pending bookings don't conflict.

8. **Append-only tables.** `payments` and `audit_log` have triggers blocking UPDATE and DELETE. A refund is a NEW row with status `REFUNDED`. Breaking these triggers breaks the audit trail.

9. **The session time zone must match.** `database.Open()` verifies that MySQL's `@@session.time_zone` matches `DB_SESSION_TIME_ZONE` config. A mismatch means `NOW()` in procedures produces wrong times, breaking lock expiry math.

10. **`ConfirmRequest` accepts only two fields.** `coupon_code` and `method`. No `total`, `amount`, or `price` field. Strict binding rejects them. The discount is computed server-side by `sp_confirm_booking`.

11. **SSE events publish AFTER commit.** Events are published outside the transaction. Publishing inside would advertise seats that a rollback might take back.

12. **The `no-params:` marker is not optional.** Repository code rejects parameterless queries by default (catches forgotten `AND user_id = ?`). Public reads must explicitly opt out.

13. **Refresh token reuse = family revocation.** Replaying a used refresh token revokes the entire token family. This is the reuse detection mechanism.

14. **Admin has no DELETE grant.** Soft-delete via `is_active = 0`. A real DELETE attempt is MySQL 1142 (INSERT/UPDATE privilege required). This is deliberate for audit trail preservation.

### Performance Considerations

- **LATERAL join in `v_show_availability`** — efficient per-show counting but could become expensive with thousands of shows. Index `idx_ss_show_status` covers the inner scan.
- **`idx_ss_sweep`** — `(status, locked_until)` index exists specifically for the expiry sweep event.
- **Connection pool sizing** — Customer pool is larger than admin pool (many browsers vs. few dashboards). `WaitCount`/`WaitDuration` in pool stats signal when MaxOpen is too low.
- **SSE client buffer** — 32 events per subscriber. A slow browser drops events rather than blocking the transaction.

### Hardcoded Business Rules

| Rule | Location | Value |
|------|----------|-------|
| Max seats per booking | Trigger `trg_seat_lock_cap` | 10 |
| Lock window | `settings.lock_minutes` | 10 minutes (configurable via DB) |
| Refund bands | `fn_refund_amount` | 100%/75%/50%/0% at 48h/24h/12h/0h |
| bcrypt cost | `auth/password.go` | 12 |
| Access token TTL | Config `JWT_ACCESS_TTL` | 15 minutes |
| Password min length | `registerRequest` binding | 10 characters |
| Rating range | `ck_review_rating` | 1-10 |
| Food quantity cap | `ck_bf_qty` | 1-10 |

---

## 10. Technical Reference & Glossary

### Domain Glossary

| Term | Definition |
|------|-----------|
| **Show** | A scheduled screening of a movie at a specific screen and time |
| **Show Seat** | A per-show copy of a physical seat with its own status and price |
| **Lock** | A 10-minute temporary hold on seats; creates a PENDING booking |
| **Hold** | Same as Lock; the endpoint uses "holds" in its URL |
| **Pending Booking** | A booking in PENDING status (seats locked, not yet paid) |
| **Confirm** | Mock payment that transitions PENDING → CONFIRMED |
| **Ticket Code** | CHAR(32) unique identifier on the e-ticket |
| **Sweep Event** | `ev_release_expired_locks` — MySQL event that cleans up expired locks |
| **Principal** | The authenticated caller derived from a verified JWT |
| **Family** | A group of refresh tokens sharing a `family_id`; revocation is family-wide |
| **Tier** | Seat pricing tier (e.g., Silver, Gold, Platinum) with a price multiplier |
| **DEFINER View** | A MySQL view that executes with the definer's privileges, not the caller's |
| **Snapshot** | A price value frozen at creation time (e.g., `show_seats.price`, `booking_food.unit_price`) |

### Key Classes / Structs

| Struct | File | Purpose |
|--------|------|---------|
| `Config` | `internal/config/config.go` | Validated runtime configuration |
| `Pools` | `internal/database/pools.go` | Dual MySQL pool manager |
| `Manager` | `internal/auth/jwt.go` | JWT sign/verify with RS256 keypair |
| `Principal` | `internal/models/principal.go` | Authenticated caller identity from JWT |
| `Handler` | `internal/handlers/handlers.go` | HTTP layer owner with customer + admin repos |
| `Deps` | `internal/handlers/handlers.go` | Dependency injection struct for Handler |
| `Hub` | `internal/sse/hub.go` | In-process SSE fan-out |
| `Subscriber` | `internal/sse/hub.go` | One browser SSE connection |
| `Error` | `internal/dberr/dberr.go` | API-safe error with status, code, message |
| `Amount` | `internal/models/amount.go` | Decimal money type (not float) |
| `Statements` | `internal/repository/statements.go` | Prepared statement cache |
| `CustomerRepo` | `internal/repository/customer.go` | Customer-scoped data access |
| `AdminRepo` | `internal/repository/admin.go` | Admin-scoped data access |

### Key Functions

| Function | File | Purpose |
|----------|------|---------|
| `database.Open()` | `pools.go` | Opens both pools with session verification |
| `database.PoolFor()` | `pools.go` | Role → pool mapping (single point) |
| `auth.LoadManager()` | `jwt.go` | Loads RSA keypair from disk |
| `auth.Verify()` | `jwt.go` | Validates JWT with pinned RS256 |
| `dberr.From()` | `dberr.go` | Translates any error to API-safe error |
| `handler.fail()` | `handlers.go` | Writes error response |
| `handler.UserID()` | `handlers.go` | Extracts user ID from verified token |
| `repository.InTx()` | `transaction.go` | Executes function in a transaction |
| `repository.WithRetry()` | `transaction.go` | Retries on deadlock/lock timeout |
| `hub.Publish()` | `hub.go` | Fans event to all subscribers for a show |

---

## 11. API Reference

### Authentication Routes (`/api/auth`)

| Method | Path | Auth | Handler | Description |
|--------|------|------|---------|-------------|
| POST | `/auth/login` | No | `Login` | Exchange credentials for access token + refresh cookie |
| POST | `/auth/register` | No | `Register` | Create customer account |
| POST | `/auth/refresh` | Cookie | `Refresh` | Rotate refresh token, get new access token |
| POST | `/auth/logout` | Cookie | `Logout` | Revoke refresh family |
| GET | `/auth/me` | Bearer | `Me` | Current user profile |
| POST | `/auth/totp/setup` | Bearer | `SetupTOTP` | Initialize 2FA |
| POST | `/auth/totp/enable` | Bearer | `EnableTOTP` | Activate 2FA |
| POST | `/auth/totp/disable` | Bearer | `DisableTOTP` | Deactivate 2FA |
| GET | `/auth/sessions` | Bearer | `ListSessions` | Active sessions |
| DELETE | `/auth/sessions/:familyID` | Bearer | `RevokeSession` | Revoke specific session |
| DELETE | `/auth/sessions` | Bearer | `RevokeAllSessions` | Revoke all sessions |

### Public Routes (`/api`)

| Method | Path | Handler | Description |
|--------|------|---------|-------------|
| GET | `/cities` | `Cities` | Active cities list |
| GET | `/movies` | `Movies` | Movie catalogue |
| GET | `/movies/:id` | `MovieDetail` | Movie with cast and rating |
| GET | `/movies/:id/shows` | `MovieShows` | Shows for a movie |
| GET | `/movies/:id/reviews` | `MovieReviews` | Public reviews |
| GET | `/shows` | `Shows` | All shows with availability |
| GET | `/shows/:id` | `ShowDetail` | Show header |
| GET | `/shows/:id/seats` | `SeatMap` | Full seat map |
| GET | `/food` | `Food` | Food menu |
| GET | `/shows/:id/seats/stream` | `StreamSeats` | SSE seat updates |

### Customer Routes (`/api`, authenticated)

| Method | Path | Handler | Description |
|--------|------|---------|-------------|
| POST | `/shows/:id/lock` | `LockSeats` | Lock seats (10-min hold) |
| DELETE | `/holds/:bookingID` | `ReleaseLock` | Abandon checkout |
| GET | `/bookings` | `Bookings` | Booking history |
| GET | `/bookings/pending` | `PendingBooking` | Resume checkout |
| GET | `/bookings/:bookingID` | `Booking` | Booking detail |
| POST | `/bookings/:bookingID/confirm` | `ConfirmBooking` | Mock payment |
| POST | `/bookings/:bookingID/cancel` | `CancelBooking` | Cancel + refund |
| GET | `/bookings/:bookingID/refund-preview` | `RefundPreview` | Preview refund |
| POST | `/movies/:id/reviews` | `AddReview` | Write review |
| POST | `/shows/:id/waitlist` | `JoinWaitlist` | Join waitlist |
| POST | `/bookings/:bookingID/food` | `AddFood` | Add food item |
| GET | `/loyalty` | `GetLoyalty` | Loyalty balance |

### Admin Routes (`/api/admin`, admin role required)

| Method | Path | Handler | Description |
|--------|------|---------|-------------|
| POST | `/shows/generate` | `GenerateShows` | Bulk show creation |
| POST | `/reports/revenue` | `DailyRevenue` | Revenue report |
| GET | `/integrity` | `Integrity` | Data integrity check |
| GET | `/audit` | `AuditLog` | Audit log viewer |
| GET | `/analytics/*` | Various | 8 analytics endpoints |
| CRUD | `/cities`, `/theatres`, `/movies`, `/shows`, `/coupons`, `/food` | Various | Catalogue management |

### Error Response Shape

Every error follows this structure:
```json
{
  "error": "Human-readable message safe to display",
  "code": "MACHINE_READABLE_CODE",
  "details": { "optional": "structured data" },
  "request_id": "correlation-id"
}
```

Error codes: `BAD_REQUEST`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `SEAT_UNAVAILABLE`, `SEAT_LIMIT`, `LOCK_EXPIRED`, `COUPON_INVALID`, `DUPLICATE`, `INVALID_VALUE`, `RETRY`, `RATE_LIMITED`, `PAYMENT_FAILED`, `TIMEOUT`, `INTERNAL`.

---

## 12. Known Gaps & Unverified Paths

| Area | Status | Detail |
|------|--------|--------|
| Backend | ✅ Compiles, tests pass | `gofmt -l .`, `go vet ./...`, `go test ./...` all clean |
| Frontend | ✅ Builds, tests pass | 9 test suites / 32 tests pass |
| Database schema | ✅ Written and live-verified once | See `db/DBA_REPORT.md` |
| Docker Compose | ⚠️ Valid YAML, never run | No Docker in authoring environment |
| Backup scripts | ⚠️ `bash -n` clean | Never executed against a live server |
| PITR restore | ⚠️ Written | Never tested against real binary logs |
| Post-DBA follow-up | ⚠️ Written and compiles | Holiday calendar, `fn_calculate_price`, loyalty wiring — not re-run against MySQL |
| Full HTTP round trip | ❌ Not exercised | Integration tests require live MySQL |
| `staticcheck` | ❌ Not installed | Guardrail silently no-ops for this check |
| Kafka integration | ⚠️ Producer code exists | Never tested with running Kafka |
| Payment | ✅ Mock only | `MOCK_UPI`, `MOCK_CARD`, `MOCK_WALLET` — no real payment gateway |

### Verification Commands

```bash
# Backend
cd apps/api && gofmt -l . && go vet ./... && go build ./... && go test ./...

# Frontend
cd apps/web && npm run build && npm test -- --watchAll=false

# From monorepo root
npm run build && npm test
```

---

*This document is a point-in-time snapshot. Verify claims against the current codebase before making changes.*
