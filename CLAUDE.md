# CLAUDE.md

This file provides top-level guidance for Claude Code when working in the GrabMySeat repository.

## Overview

GrabMySeat is a **DBMS mini-project**: a cinema seat-booking system built to demonstrate
transaction control, locking, normalisation, and least-privilege access control.

It is a teaching repository first and a working system second. Explanations of *why* a
design choice was made are as important as the code itself — do not silently "improve" a
deliberate DBA trade-off without saying so in the commit/summary.

Uses a **modular CLAUDE.md architecture**: this root file is navigation only. Load the
sub-guide that matches your task before editing anything.

## Quick Navigation

| Task | Read |
|------|------|
| Go/Gin API, auth, handlers, repositories | [apps/api/CLAUDE.md](apps/api/CLAUDE.md) |
| React components, hooks, styling, tokens | [apps/web/README.md](apps/web/README.md) |
| Schema, stored routines, migrations, backups | [db/CLAUDE.md](db/CLAUDE.md) |
| Hooks, agent, slash commands | [.opencode/CLAUDE.md](.opencode/CLAUDE.md) |

## Project Structure

```
GrabMySeat/
├── apps/api/                   # Go + Gin API
│   ├── cmd/api/main.go         # Entrypoint
│   ├── internal/
│   │   ├── config/             # Env config, fails fast on bad config
│   │   ├── auth/               # RS256 JWT verify, bcrypt cost 12
│   │   ├── database/           # Dual sqlx pools, role -> pool switch
│   │   ├── dberr/              # MySQL error -> HTTP status taxonomy
│   │   ├── handlers/           # HTTP layer, router, streaming
│   │   ├── middleware/         # Request ID, logging, security headers, rate limit
│   │   ├── models/             # Principal, amounts, request/response DTOs
│   │   ├── repository/         # Prepared statements + queries.sql (sqlc source)
│   │   └── sse/                # Seat event hub
│   ├── go.mod
│   └── README.md
├── apps/web/                   # React 18 + Create React App + Tailwind SPA
│   ├── src/components/         # seats/, showtimes/, checkout/, ui/
│   ├── src/hooks/              # useSeatStream, useCountdown
│   ├── src/theme/              # tokens.json (source of truth), brand.js
│   ├── src/styles/index.css    # Compiled-CSS verification target
│   ├── scripts/verify-brand.mjs
│   └── README.md
├── db/                       # bootstrap, security, seed, tests/, migrations/
│   └── migrations/           # Forward-only: 0001..0004 (see db/CLAUDE.md)
├── docs/
│   ├── DESIGN_SYSTEM.md        # Normative UI spec
│   └── LOCAL_INFRASTRUCTURE.md # Network isolation, backup, PITR runbook
├── scripts/
│   ├── backup-mysqldump.sh     # Logical backup
│   └── pitr-restore.sh         # Binary-log point-in-time recovery drill
├── .opencode/                  # Plugin, agent, slash commands (see .opencode/CLAUDE.md)
├── docker-compose.yml          # Isolated local stack
├── GRABMYSEAT_DBA_EXECUTION_PROMPT.md    # Authoritative database build prompt
├── GRABMYSEAT_GO_BACKEND_EXECUTION_PROMPT.md
└── GrabMySeat_DBMS_Mini_Project_Plan.md  # Authoritative blueprint
```

## Architecture

**Stack**: React SPA + Go/Gin API + MySQL 8 + Kafka

```
Browser ──> CRA dev server (3000) ──> Go/Gin (8080) ──> MySQL 8
                                            └─> Kafka (seat + booking events)
```

**Two accounts, two pools, one schema**: MySQL error **1044** (access denied) is the
production mechanism for role separation — `gms_customer` and `gms_admin` grants on the
`grabmyseat` schema are enforced by MySQL itself, not by Go-side `if` statements. The JWT
role claim selects the pool in `internal/database/pools.go`.

```
JWT claim ──> internal/database.PoolForRole ──> gms_customer pool (read/write scoped)
                                            └─> gms_admin pool    (reports, audit)
```

## Core Principles

1. **No ORM, ever.** Raw `sqlx` + `sqlc`, prepared statements only. Never build SQL by
   concatenating user input. Injection prevention is *structural*, not input-filtering.
2. **Trust the database for access control.** Enforce authorisation in grants and stored
   routines so a bug in Go cannot escalate a customer to admin.
3. **Never trust the client.** Price, role, and status are server-side facts. A request
   body may state which seats and how many — never how much they cost or who you are.
4. **No plaintext passwords.** bcrypt cost 12 for storage; refresh tokens stored hashed
   and rotated on every use.
5. **Preserve the DBA's deliberate decisions.** Snapshot denormalisation, gap/record lock
   choices, and view-based privilege reduction are intentional. See `db/CLAUDE.md`.
6. **Transactional integrity is non-negotiable.** Seat locking, expiry, and booking
   creation must be atomic and idempotent under retry.
7. **Document deviations.** If you change a contract from the blueprint or the execution
   prompts, record it in the relevant README.

## Tech Stack

- **Frontend**: React 18, Create React App, Tailwind CSS 3.4, no component library
- **Backend**: Go (see `apps/api/go.mod`), Gin 1.10, `sqlx` 1.4, `golang-jwt` v5
- **Database**: MySQL 8.0.40, InnoDB, `REPEATABLE READ`, Event Scheduler, binlog ON
- **Streaming**: Kafka 3.8 (KRaft) for seat/booking events; SSE to the browser
- **Infra**: Docker Compose, internal network for data services
- **Validation**: `gofmt`, `go vet`, `go build`, `go test -race`; `npm test` and `npm run build`

## Setup

```bash
# 1. Infrastructure (MySQL + Kafka, internal network)
docker compose up -d mysql kafka

# 2. Database schema + routines
#    See db/CLAUDE.md — run db/apply.sh (bootstrap, migrations 0001..0004,
#    security.sql, seed); then bash db/tests/verify.sh against live MySQL.

# 3. Backend
cd apps/api && go mod download && go build ./...

# 4. Frontend
cd apps/web && npm install
```

**Prerequisites**: Go (module targets `go 1.26.7`), Node 20+, Docker, Git Bash or WSL
(the `scripts/*.sh` need a POSIX shell), `staticcheck` for the full guardrail
(`go install honnef.co/go/tools/cmd/staticcheck@latest`).

## Quick Reference

```bash
# Backend
cd apps/api
gofmt -l .                 # Must print nothing
go vet ./...               # Must print nothing
go build ./...
go test ./...              # package count may change as handlers are added
go test -race ./...        # Race detector

# Frontend
cd apps/web
npm run dev                # Dev server
npm run build              # Production build
npm test -- --watchAll=false

# Database
docker compose up -d mysql
docker compose exec mysql mysql -uroot -p -e "SHOW VARIABLES LIKE 'event_scheduler'"
docker compose exec mysql mysql -uroot -p -e "SHOW BINARY LOGS"

# Backup / recovery
bash scripts/backup-mysqldump.sh --dry-run
bash scripts/backup-mysqldump.sh
bash scripts/pitr-restore.sh --help

# OpenCode slash commands
/demo-reset <schema>        # Rebuild schema, verify Event Scheduler is ON
/test-deadlock              # Provoke and observe MySQL error 1213
/verify-integrity           # sp_check_integrity() + independent re-derivation
```

## Testing Strategy

- **Backend unit**: config parsing, role→pool switch (closed set, case variants,
  injection-shaped values), JWT verification, bcrypt cost, error taxonomy, SSE hub.
- **Backend integration**: requires a live MySQL — `sp_lock_seats` under concurrency,
  transactions, idempotency persistence, end-to-end SSE. The database-layer checks were run
  live once (see `db/DBA_REPORT.md`), but the full HTTP round trip is **not yet exercised**
  in this environment; see `apps/api/README.md` for the explicit gap list.
- **Frontend**: `npm test -- --watchAll=false` plus `npm run build` verifies runtime logic and
  production bundling (see `apps/web/README.md`).

## Important Notes

- **Load the sub-guide before editing.** The modular files are where the real rules live.
- **The guardrail is a hard boundary.** `.opencode/plugin/gms-guardrails.ts` blocks
  destructive SQL in `db/migrations/` (`DROP TEMPORARY TABLE` inside procedures is
  deliberately allowed — see `.opencode/plugin/README.md`). Do not work around it, and do
  not relocate migrations to dodge it.
- **`db/migrations/` is written and forward-only.** The schema must stay consistent with
  the DBA execution prompt; record deliberate deviations in `db/DBA_REPORT.md` rather than
  resolving them silently.
- **Unverified means unverified.** The DBA report holds the one live verification run; the
  post-report follow-up edits, backup/PITR scripts, and Docker stack have not run here.
  Say so rather than implying otherwise.
- **Git**: repository initialised (commit `ebcab9f`); the DBA deliverables and follow-up
  edits are uncommitted in the working tree. Stage deliberately.

---

For detailed guidelines, see context-specific CLAUDE.md files in subdirectories.

**Project Type**: Full-Stack DBMS Mini-Project (Teaching)
**Architecture**: Modular with context-specific CLAUDE.md files
**Status**: Backend compiles and unit-tests clean; database schema written and live-verified once (see db/DBA_REPORT.md); post-report follow-up edits unrun
