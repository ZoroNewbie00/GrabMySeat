# CLAUDE.md

Guidance for the Go + Gin backend of GrabMySeat. Read this before editing anything under `apps/api/`.

## Overview

A REST + SSE API over MySQL 8 with **one schema** (`grabmyseat`) reached by **two accounts**
(`gms_customer`, `gms_admin`) through **two `sqlx` pools**. The pool is chosen from the
verified JWT role claim.

Authority order: `GrabMySeat_DBMS_Mini_Project_Plan.md` → `GRABMYSEAT_DBA_EXECUTION_PROMPT.md`
→ `GRABMYSEAT_GO_BACKEND_EXECUTION_PROMPT.md` → this guide → existing code.

## Layout

| Path | Responsibility |
|------|----------------|
| `cmd/api/main.go` | Entrypoint, graceful shutdown, dependency wiring |
| `internal/config` | Env parsing; fails fast on invalid configuration |
| `internal/auth` | RS256 JWT verification, bcrypt, role extraction |
| `internal/database/pools.go` | Role → pool mapping (**the authorisation boundary**) |
| `internal/dberr` | MySQL error number → HTTP status taxonomy |
| `internal/handlers` | HTTP layer: decode, call repo, map errors |
| `internal/middleware` | Request ID, logging, security headers, rate limiting |
| `internal/models` | `Principal`, money, DTOs |
| `internal/repository` | Prepared statements; `queries.sql` is the sqlc source |
| `internal/sse` | Seat event hub, subscriber lifecycle |

## Layering Rules

```
handler  → repository → pool (sqlx)
   ↓          ↓
  dberr    models
```

- Handlers must not contain SQL. Repositories must not import `gin` or `net/http`.
- `models.Principal` is the only accepted source of "who is calling". **A user id in a
  request body is not authentication** — ignore it.
- Error translation happens in `dberr`, once. Do not sprinkle `if err == sql.ErrNoRows`
  through handlers.

## Non-Negotiables

1. **No ORM.** `sqlx` + `sqlc` + prepared statements only.
2. **No string-built SQL.** No `fmt.Sprintf` into a query, ever. Adding a variable number
   of placeholders means building the placeholder list programmatically while keeping
   *all values* bound.
3. **RS256 only.** Pin the expected algorithm; validate `iss`, `aud`, `exp`. Never accept
   `HS256`/`none` — that is the algorithm-confusion vulnerability.
4. **bcrypt cost 12.** Refresh tokens stored **hashed**, rotated on every use.
5. **Server-side price.** `sp_lock_seats` derives the price from the seat tier inside the
   transaction. A `price` or `amount` field in a request body must be ignored even if the
   struct would accept it.
6. **Admin pool unreachable from customer requests.** `internal/database.PoolForRole` must
   return the customer pool or an error for anything that is not exactly an admin role.
   The switch is **closed**: no `default` that falls back to a privileged pool.

## Error Taxonomy

Map in `internal/dberr`, do not invent ad-hoc statuses:

| MySQL | Meaning | HTTP |
|-------|---------|------|
| 1062 | Duplicate key (seat already taken) | 409 |
| 1205 | Lock wait timeout | 409 |
| 1213 | Deadlock — **retryable** | 503 + `RETRY` |
| 1044 / 1142 | Access denied (role separation working) | 403 |
| 1040 | Too many connections | 503 |

A seat held by someone else is 409 `SEAT_UNAVAILABLE`. A surviving deadlock is **not** 409 —
it is 503 with a retry hint. Keep that distinction.

## Concurrency

- Every multi-statement write runs through `repository.Transaction`.
- `sp_lock_seats` is the contention point. On 1213, retry with **jittered** backoff; on
  1062/1205, fail the user cleanly.
- Idempotency keys are written in the same transaction as the booking, so a retried request
  cannot double-book.
- The SSE hub must clean up subscribers on client disconnect. Leaked subscribers are the
  classic failure here — `sse/hub_test.go` covers it.

## Routes

```
GET    /healthz  /readyz
POST   /api/auth/{login,register,refresh,logout}   GET /api/auth/me
GET    /api/{cities,shows,food}                    GET /api/shows/:id{,/seats}
GET    /api/movies?city=&q=&genre=&language=&min_rating=&max_rating=
GET    /api/movies/:id{,/shows,/reviews}           (shows accepts ?city= & ?date=)
POST   /api/movies/:id/reviews                     (auth)
POST   /api/shows/:id/waitlist                     (auth)
GET    /api/waitlist                               (auth)
DELETE /api/waitlist/:id                           (auth)
GET    /api/notifications                          (auth)
PATCH  /api/notifications/:id/read                 (auth)
POST   /api/bookings/:bookingID/food               (auth)
GET    /api/shows/:id/seats/stream                (SSE, no auth middleware — read-only)
POST   /api/shows/:id/lock                        (auth)
DELETE /api/holds/:bookingID                      (auth)
GET    /api/bookings{,/pending,/:bookingID}
POST   /api/bookings/:bookingID/{confirm,cancel}
GET    /api/bookings/:bookingID/refund-preview
POST   /api/admin/shows/generate   GET /api/admin/{integrity,audit}
GET    /api/admin/revenue/theatres POST /api/admin/reports/revenue
POST   /api/admin/tickets/scan
```

Optional filters bind a parameter twice in `queries.sql` — once as an `IS NULL`
test, once as the comparison — so every combination is one prepared statement.
An omitted filter is NULL, and NULL matches every row. Never assemble SQL for a
variable filter list.

`/stream` sits outside the auth group deliberately: it carries seat *status*, never identity
or pricing, and the connection carries an access token.

## Verification

Run all four. Paste real output; never claim a pass you did not observe.

```bash
cd apps/api
gofmt -l .          # must be empty
go vet ./...        # must be empty
go build ./...      # must be empty
go test -race ./...
```

`gofmt -l .` printing a filename is a failure. An OpenCode hook also runs `gofmt` and
throttled `staticcheck` automatically on `.go` writes — but `staticcheck` is **not installed**
by default, and that half silently no-ops. Verify manually before trusting it.

The full `go test -race ./...` run exceeds the 180 s command timeout in this environment;
run package-scoped (e.g. `go test -race ./internal/dberr ./internal/repository
./internal/handlers ./internal/auth`) or with a longer timeout.

## Known Gaps

Live database evidence is in [`../db/DBA_REPORT.md`](../db/DBA_REPORT.md) (137 checks green
at report time). The **post-report follow-up** edits (holiday pricing, audit writers,
refresh-token family, admin DCL, caps) are written and compile clean but have **not** been
re-run against MySQL here; end-to-end SSE and the backup/PITR scripts remain unexercised.
Do not describe those paths as tested.

The customer repository scope contains **0** direct base-table statements — everything was
repointed to views and DEFINER procedures in the DBA phase (see `db/DBA_REPORT.md`, Change
Log #2). The separation is enforced by grants (error 1044), not by application checks.

---

**Authority**: `GrabMySeat_DBMS_Mini_Project_Plan.md` → `GRABMYSEAT_DBA_EXECUTION_PROMPT.md`
**Companion**: [../../db/CLAUDE.md](../../db/CLAUDE.md), [../../apps/web/README.md](../../apps/web/README.md)
