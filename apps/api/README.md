# GrabMySeat — Backend

Go 1.26 + Gin HTTP service for GrabMySeat, the BookMyShow-style movie ticket
booking platform. The service holds **no business rules of its own**: pricing,
seat availability, lock expiry, the 10-seat cap and every booking invariant live
in MySQL 8 as constraints, triggers, views and `SQL SECURITY DEFINER`
procedures. Go is the authenticated, rate-limited, validated transport in front
of that authority.

Module path: `github.com/grabmyseat/backend`

---

## 1. The one-paragraph version

Two MySQL identities connect instead of one. A customer's request only ever
reaches `gms_customer`, which can read the public views and `CALL` the DEFINER
procedures; an administrator's request only ever reaches `gms_admin`, which owns
the catalogue. The pool is chosen from the role claim of a **verified** JWT, in
one function (`Pools.PoolFor`), and there is no fallback path to the admin pool.
A seat lock is therefore not an `UPDATE` written by Go — it is
`CALL sp_lock_seats(?, ?, ?)` inside a transaction, and the amount in the
response is read back out of `bookings.total_amount` rather than computed on the
client or in Go.

---

## 2. Layout

```
cmd/api/main.go              Start-up order, graceful shutdown
internal/config/             Environment loading, validation, redaction
internal/database/           Two pools, session verification, role→pool switch
internal/auth/               RS256 JWT issue/verify, bcrypt, request middleware
internal/models/             Money, principal, API error and response shapes
internal/middleware/         Request ID, logging, recovery, CORS, headers, limits
internal/handlers/           Route table, decode/encode helpers, one file per area
internal/repository/         All SQL (queries.sql), prepared-statement caches
internal/sse/                Per-show fan-out hub with replay and heartbeats
internal/dberr/              MySQL error → HTTP status + stable code
```

SQL lives in exactly one place: `internal/repository/queries.sql`. It is both the
`sqlc` input and the `go:embed`-ed source the binary prepares at start-up, so
`sqlc generate` cannot produce code that disagrees with what the server executes.

---

## 3. Running it

### 3.1 Required environment

| Variable | Meaning |
| --- | --- |
| `APP_ENV` | `dev` or `prod`. `prod` forces `JWT_COOKIE_SECURE=true` and `DEV_SQL_INSPECTOR=false`. |
| `HTTP_ADDR` | Listen address, default `:8080`. |
| `DB_CUSTOMER_DSN` | `gms_customer` DSN. Must contain `parseTime=true`; `multiStatements` and `interpolateParams` must be absent. |
| `DB_ADMIN_DSN` | `gms_admin` DSN, same shape rules. |
| `DB_SESSION_TIME_ZONE` | Offset the MySQL accounts are configured with, default `+05:30`. Verified at boot. |
| `DB_LOCK_WAIT_TIMEOUT_SECONDS` | Expected `innodb_lock_wait_timeout`, default `5`. Verified at boot. |
| `JWT_PRIVATE_KEY_PATH` / `JWT_PUBLIC_KEY_PATH` | Paths to the PEM RS256 key pair. |
| `JWT_ISSUER` / `JWT_AUDIENCE` | Both pinned on issue *and* verify. |
| `JWT_ACCESS_TTL` | Default `15m`; `Validate` rejects anything over `1h`. |
| `JWT_COOKIE_SECURE` | Refresh cookie `Secure` flag. |
| `CORS_ORIGINS` | Explicit origin allowlist. `*` is refused at start-up. |
| `LOCK_MINUTES` | Lock window, default `10`. |
| `MAX_SEATS_PER_BOOKING` | Default and ceiling `10`. |
| `RATE_LIMIT_*` | `PUBLIC`, `LOGIN`, `LOCK` counts and windows. |
| `SSE_MAX_PER_CLIENT` / `SSE_MAX_TOTAL` / `SSE_HEARTBEAT` | Stream caps and heartbeat interval. |
| `LOG_LEVEL` | `debug` enables debug logging. |

Example:

```bash
export APP_ENV=dev
export DB_CUSTOMER_DSN='gms_customer:secret@tcp(127.0.0.1:3306)/grabmyseat?parseTime=true&loc=Asia%2FKolkata'
export DB_ADMIN_DSN='gms_admin:secret@tcp(127.0.0.1:3306)/grabmyseat?parseTime=true&loc=Asia%2FKolkata'
export JWT_PRIVATE_KEY_PATH=/run/secrets/jwt_private.pem
export JWT_PUBLIC_KEY_PATH=/run/secrets/jwt_public.pem
go run ./cmd/api
```

Nothing listens until the service can actually serve a request. Configuration is
validated, both pools are dialled and their session settings checked, and every
statement in the scope is `PREPARE`d — a malformed statement or a missing stored
procedure is a boot failure, not a customer's 500.

`config.Load()` reports every unusable environment value at once. An
out-of-range number is an error rather than a silent default, because
`DB_CUSTOMER_MAX_OPEN=25x` that quietly boots on `25` is the worst kind of
misconfiguration.

---

## 4. API surface

The hand-maintained OpenAPI contract is [`../../docs/openapi.yaml`](../../docs/openapi.yaml).
It covers the public booking surface and the shared error envelope; route
implementation remains authoritative when a new endpoint is introduced.

Public: `GET /healthz`, `GET /readyz`,
`POST /api/auth/{login,register,refresh,logout}`, `GET /api/auth/me`,
`GET /api/cities`, `GET /api/movies`, `GET /api/shows`, `GET /api/shows/:id`,
`GET /api/shows/:id/seats`, `GET /api/food`,
`GET /api/shows/:id/seats/stream` (SSE), `GET /api/shows/:id/seats/stream/stats`.

Authenticated as `CUSTOMER`: `POST /api/shows/:id/lock`, `DELETE /api/holds/:bookingID`,
`GET /api/bookings`, `GET /api/bookings/pending`, `GET /api/bookings/:bookingID`,
`POST /api/bookings/:bookingID/{confirm,cancel}`, `GET /api/bookings/:bookingID/refund-preview`.

Authenticated as `ADMIN` **and** holding the `ADMIN` role: `POST /api/admin/shows/generate`,
`POST /api/admin/reports/revenue`, `GET /api/admin/integrity`, `GET /api/admin/audit`,
`GET /api/admin/revenue/theatres`, `POST /api/admin/tickets/scan`.

The route table in `internal/handlers/router.go` is the readable statement of who
may do what. Global middleware order is request ID → recovery → logging →
security headers → CORS → body limit. `NoRoute`/`NoMethod` are registered as such
rather than as global middleware, because a global handler runs *before* the
matched route and would answer every request with 404 and then run the real
handler anyway.

---

## 5. Error contract

Every failure is `{ "error": string, "code": string, "request_id": string }`,
where `code` is the stable token the frontend switches on and `request_id`
matches the `X-Request-ID` response header. Raw MySQL text, SQL and stack traces
never reach a client.

| Situation | Status | Code |
| --- | --- | --- |
| Malformed body, unknown JSON field, bad path id | 400 | `BAD_REQUEST` |
| Missing / invalid / expired token | 401 | `UNAUTHORIZED` |
| Wrong role for the route | 403 | `FORBIDDEN` |
| Absent, or exists but not yours | 404 | `NOT_FOUND` |
| Seat held by someone else | 409 | `SEAT_UNAVAILABLE` |
| More than 10 seats | 409 | `SEAT_LIMIT` |
| Lock window elapsed | 409 | `LOCK_EXPIRED` |
| Coupon invalid or exhausted | 409 | `COUPON_INVALID` |
| Idempotency key reused with a different body | 409 | `DUPLICATE` |
| Foreign-key violation | 409 | `INVALID_VALUE` |
| Simulated payment declined | 409 | `PAYMENT_FAILED` |
| Deadlock / lock-wait timeout after one retry | 503 | `RETRY` |
| MySQL access denied (1142/1044) | 403 | `FORBIDDEN` |
| SQL syntax error (1064) | 500 | `INTERNAL` |
| Rate limit exceeded | 429 | `RATE_LIMITED` |

A deadlock that survives the retry is `503 RETRY`, not `409`: the seats are busy,
so the honest instruction is to try again. A seat another customer actually
holds is a different failure and is `409 SEAT_UNAVAILABLE` with the ids attached.

`SIGNAL SQLSTATE '45000'` text is matched against a whitelist. A known message
maps to its code; an unknown one degrades to a generic 409 rather than leaking
procedure internals.

Development diagnostics (`/api/dev/*`) are registered only when
`APP_ENV=dev` and `DEV_SQL_INSPECTOR=true`. They are never present in production,
even if a production environment is misconfigured with the development switch.

---

## 6. Security properties and where to find them

- **Parameter binding only.** No query string is ever built at runtime. The one
  variable-length value, the seat id list, travels as a JSON array consumed by
  `JSON_TABLE` — never as a comma-split string the procedure would have to
  rebuild into SQL.
- **Server-side pricing.** `total_amount` is read from `bookings` after
  `sp_lock_seats` writes it. The request body has no amount field, and strict
  binding with `DisallowUnknownFields` turns a client that sends one into a 400.
- **RS256 with pinned claims.** The parser accepts one algorithm, pins issuer and
  audience and checks expiry with `jwt.WithTimeFunc`, so issuance and verification
  share one clock. `alg=none` and an HS256 token signed with the public key are
  rejected by construction, and both are tested.
- **Refresh rotation.** Refresh tokens are stored hashed, rotated on use, and
  revokable as a family so a stolen token cannot outlive one rotation.
- **bcrypt cost 12**, compared in constant time.
- **Rate limits** on login (IP + email), public reads (IP) and seat locks (user id).
- **`locked_by` never leaves the repository.** The seat map turns it into a
  boolean `mine`; the SSE stream carries statuses only.
- **Owner scoping in SQL.** A user-scoped read always carries `AND user_id = ?`
  with the id bound from the verified token, so another user's booking is
  indistinguishable from one that does not exist. The catalog parser refuses any
  customer statement that binds no parameters unless it carries an explicit
  `no-params:` justification, because a forgotten `AND user_id = ?` looks exactly
  like that.
- **Role-scoped prepared statements.** Everything below `-- scope: admin` is
  prepared on the admin pool only. `customer_role` has no `EXECUTE` on those
  procedures, so preparing them as `gms_customer` would fail the boot — which is
  the point. A test asserts the two scopes partition the catalog.
- **Idempotency.** `lock`, `confirm` and `cancel` accept an `Idempotency-Key`.
  The stored `request_hash` is compared, so a key reused with a different body is
  `409 DUPLICATE` instead of a replay of the first call's result.

---

## 7. SSE

`GET /api/shows/:id/seats/stream` is public and unauthenticated on purpose: it
carries seat statuses and nothing else. The hub fans out per show, supports a
bounded replay for reconnecting clients, drops a slow consumer rather than
blocking a publisher, and caps connections per client and in total.

Subscriber event channels are **never closed** by the hub — a `Publish` holding
the lock that closes a channel while another `Publish` is mid-send panics with
`send on closed channel`. Shutdown and detachment are signalled through a
separate `Done()` channel, and the HTTP handler selects on both.

Events are published **after** commit. An event sent from inside a transaction
would advertise seats that a rollback then takes back.

---

## 8. Tests

Everything below runs without a database. There is no mock SQL engine and no
skipped-on-CI trick; the tests assert the parts of the system that are decided in
Go.

```bash
gofmt -l .
go build ./...
go vet ./...
go test ./...
go test -race ./...
```

Covered: JWT issuance/verification and every rejection path, bcrypt, config
validation and redaction, the role→pool switch and its closed set, database error
mapping, the full route table and middleware chain, rate-limit windowing and
eviction, SSE fan-out/replay/caps/concurrency, catalog parsing and scope
partitioning, money arithmetic.

**Not** covered, and honestly so: live prepared-statement permissions, real
transaction and deadlock behaviour, idempotency persistence, audit writes and
end-to-end SSE delivery. Those need a running MySQL 8 instance with the DBA
migrations and `security.sql` applied.

---

## 9. Database contract the service depends on

The service reads the catalogue through the views `v_show_availability`,
`v_seat_status` and `v_theatre_revenue`, and writes through
`sp_register_user`, `sp_get_user_for_login`, `sp_store_refresh_token`,
`sp_get_refresh_token`, `sp_revoke_refresh_token`, `sp_revoke_refresh_token_family`,
`sp_lock_seats`, `sp_release_my_lock`, `sp_user_bookings`, `sp_confirm_booking`,
`sp_cancel_booking`, plus `fn_refund_amount`.

`v_seat_status` is the seat read path and folds expired locks into `AVAILABLE`,
so the read side never shows a ghost lock. `v_show_availability` aggregates
`effective_status` rather than raw `status`, so the header counts match the map.

`booking_seats.show_seat_id` points at `show_seats.show_seat_id`, not at
`seats.seat_id`. The two id spaces are allocated independently, so the booking
seat lines join through `show_seats`.

---

## 10. Deviations worth flagging to the DBA

Two statements in the customer scope reach base tables that the
`GRABMYSEAT_DBA_EXECUTION_PROMPT.md` grant list does not cover for
`customer_role`, which is documented as views-plus-procedures only:

- `LockedBookingTotal`, `PendingBooking`, `BookingForUser`, `PaymentByBooking`
  read `bookings` / `payments` after a procedure call.
- `ClaimIdempotencyKey` / `CompleteIdempotencyKey` / `ReleaseIdempotencyKey` write
  `idempotency_keys`.

Either the grant list is extended with narrowly scoped `SELECT` (and
`INSERT`/`UPDATE`/`DELETE` on `idempotency_keys` only), or these become
DEFINER procedures. The first is smaller and keeps the idempotency guarantee in
one place; it is the option this code assumes.
