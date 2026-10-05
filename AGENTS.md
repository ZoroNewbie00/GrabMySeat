# AGENTS.md

**Project**: grabmyseat
**Purpose**: DBMS mini-project — cinema seat booking built to demonstrate transaction control, locking, and least-privilege access control
**Type**: EXISTING_REPO
**Codex CLI Compatibility**: Supported via documented `codex exec` invocations

---

## Quick Reference

**Project Statistics**:
- **Skills**: 0 (this repo has no `.claude/skills/`; brand guidance lives in `docs/DESIGN_SYSTEM.md`)
- **Agents**: 1 (`.opencode/agent/`)
- **Commands**: 3 (`.opencode/command/`)
- **Stack**: React 18 + Vite + Tailwind · Go + Gin · MySQL 8 · Kafka

**For Codex CLI Users**:
- Use `codex exec` (never bare `codex`) so prompts are non-interactive
- Reference project instructions by path inside the prompt
- The shell scripts need Git Bash or WSL; they are not Windows batch files
- `python` is **not** on PATH here — use the `py -3` launcher

---

## Project Overview

GrabMySeat is a **teaching repository**. Explanations of *why* a design was chosen matter as
much as the code. Deliberate DBA trade-offs are documented and must not be "cleaned up" without
discussion — see [db/CLAUDE.md](db/CLAUDE.md).

Two MySQL databases are reached through two `sqlx` pools, selected by the verified JWT role.
MySQL error **1044** is the intended enforcement mechanism for that separation: authorisation
lives in grants and stored routines, not in application `if` statements.

### Current State — Read Before Assuming

| Area | State |
|------|-------|
| Backend | Compiles; `gofmt`/`vet` clean; 9 test packages pass |
| Frontend | Builds; 62 compiled-CSS checks pass |
| Database | **Not instantiated.** `db/migrations/` is empty by design |
| Infra | `docker-compose.yml` valid YAML; never run here (no Docker) |
| Backup / PITR | `bash -n` clean; **never executed against a live server** |
| Git | **No repository initialised** |

The schema is *specified* in `GRABMYSEAT_DBA_EXECUTION_PROMPT.md`, not written. Do not invent
migrations that guess at it.

---

## Agent Instructions

There is no root `CLAUDE.md` shortcut here — the project uses a **modular** layout. Read the
sub-guide matching your task before editing.

| Guide | Covers |
|-------|--------|
| [CLAUDE.md](CLAUDE.md) | Navigation, architecture, setup, core principles |
| [backend/CLAUDE.md](backend/CLAUDE.md) | Go/Gin, auth, dual pools, error taxonomy, concurrency |
| [frontend/CLAUDE.md](frontend/CLAUDE.md) | React, tokens, Tailwind v3 traps, design rules |
| [db/CLAUDE.md](db/CLAUDE.md) | Schema status, grants, routines, deliberate trade-offs |
| [.opencode/CLAUDE.md](.opencode/CLAUDE.md) | Plugin, agent, slash commands, frontmatter rules |
| [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) | **Normative** UI specification |
| [docs/LOCAL_INFRASTRUCTURE.md](docs/LOCAL_INFRASTRUCTURE.md) | Network isolation, backup, PITR runbook |

Invoking with Codex CLI:

```bash
codex exec -m gpt-5-codex -s workspace-write \
  "Read CLAUDE.md and backend/CLAUDE.md, then add a handler for GET /api/shows/:id/food"
```

---

## Available Agents

### dbms-viva-examiner

**Description**: Read-only DBMS viva examiner covering transaction control, normalisation,
ACID/isolation, and injection/IDOR prevention.

**Location**: `.opencode/agent/dbms-viva-examiner.md`

Graded against a rubric with a foundation → advanced → trap difficulty ladder. It asks, waits
for a committed answer, and refuses to accept guarantees the isolation level does not provide.

```bash
# Run as a subagent (Codex has no native subagent flag; scope it read-only)
codex exec -m gpt-5 -s read-only \
  "You are the examiner defined in .opencode/agent/dbms-viva-examiner.md.
   Begin the viva. Ask one question, then wait."
```

---

## Commands

Three slash commands, defined as Markdown bodies with a `description` frontmatter key.

| Command | Purpose |
|---------|---------|
| `/demo-reset <schema>` | Rebuild schema from migrations, prove `event_scheduler = ON` |
| `/test-deadlock` | Provoke a real MySQL 1213, report success counts and lock hold times |
| `/verify-integrity` | `sp_check_integrity()` plus independent re-derivation; non-zero exit on violation |

```bash
# Replay as plain prompts (bodies are plain Markdown)
codex exec -m gpt-5-codex -s workspace-write \
  "Follow .opencode/command/verify-integrity.md. Do not modify anything."

codex exec -m gpt-5-codex -s workspace-write \
  "Follow .opencode/command/test-deadlock.md. Build the harness, run it, show real output."
```

`/demo-reset` refuses non-loopback hosts and requires an explicit schema argument.

---

## Project Structure

```
GrabMySeat/
├── backend/
│   ├── cmd/api/main.go
│   └── internal/{auth,config,database,dberr,handlers,middleware,models,repository,sse}/
│       └── repository/queries.sql        # sqlc query source (not a migration)
├── frontend/
│   ├── src/{components,hooks,theme,styles}/
│   ├── scripts/verify-brand.mjs
│   └── tokens.json → src/theme/tokens.json   # design token source of truth
├── db/migrations/                        # EMPTY — schema comes from the DBA prompt
├── docs/{DESIGN_SYSTEM,LOCAL_INFRASTRUCTURE}.md
├── scripts/{backup-mysqldump,pitr-restore}.sh
├── .opencode/{plugin,agent,command}/
├── docker-compose.yml
└── *.md                                  # blueprint + execution prompts
```

---

## Workflow Patterns

### Backend change

```bash
codex exec -m gpt-5-codex -s workspace-write \
  "Read backend/CLAUDE.md. Implement <task>.
   Constraints: no ORM, prepared statements only, RS256 only, bcrypt cost 12,
   never trust client-supplied price/role/user-id.
   Finish by running gofmt -l ., go vet ./..., go build ./..., go test -race ./...
   and paste the real output."

cd backend && gofmt -l . && go vet ./... && go build ./... && go test -race ./...
```

### Frontend change

```bash
codex exec -m gpt-5-codex -s workspace-write \
  "Read frontend/CLAUDE.md and docs/DESIGN_SYSTEM.md. Implement <task>.
   Edit tokens only in frontend/src/theme/tokens.json.
   Note Tailwind v3 ignores a top-level 'extend' — it must nest inside 'theme'.
   Finish by running npm run build && npm run verify and paste the real output."

cd frontend && npm run build && npm run verify
```

### Database change

```bash
codex exec -m gpt-5-codex -s read-only \
  "Read db/CLAUDE.md and GRABMYSEAT_DBA_EXECUTION_PROMPT.md.
   Review <change> against the deliberate trade-offs. Flag anything that would
   alter the isolation guarantees or the privilege model."
```

Database review is deliberately read-only by default: this schema is a specification, and an
agent guessing at it produces authoritative-looking nonsense.

---

## Command Reference

| Operation | Native | Codex CLI |
|-----------|--------|-----------|
| Start session | opencode | `codex exec` |
| Backend lint/test | `cd backend && go vet ./... && go test -race ./...` | `codex exec -m gpt-5-codex "run backend checks, show output"` |
| Frontend verify | `cd frontend && npm run verify` | `codex exec -m gpt-5-codex "run npm run verify, show output"` |
| SQL guard tests | `node .opencode/plugin/sqlGuard.test.mjs` | `codex exec -m gpt-5 -s read-only "run the plugin test suite"` |
| DB reset | `/demo-reset <schema>` | `codex exec ... "Follow .opencode/command/demo-reset.md"` |
| Deadlock drill | `/test-deadlock` | `codex exec ... "Follow .opencode/command/test-deadlock.md"` |
| Integrity check | `/verify-integrity` | `codex exec ... "Follow .opencode/command/verify-integrity.md"` |

---

## MCP Integration

No MCP servers are configured for this project. Add servers under `.opencode/` if needed, and
document them here. Do not assume a tool is available because it exists elsewhere.

---

## Common Operations

```bash
# Bring up data services only (frontend/backend are behind the 'app' profile)
docker compose up -d mysql kafka

# Confirm the event scheduler is ON (holds expire on this, and it resets on restart)
docker compose exec mysql mysql -uroot -p -e "SHOW VARIABLES LIKE 'event_scheduler'"

# Confirm binlog is ON (PITR depends on it)
docker compose exec mysql mysql -uroot -p -e "SHOW BINARY LOGS"

# Backup
bash scripts/backup-mysqldump.sh --dry-run
bash scripts/backup-mysqldump.sh

# Restore drill — refuses any target not suffixed _restore_drill
bash scripts/pitr-restore.sh --help
```

---

## Best Practices

1. **Run the verification commands and paste real output.** A green claim with no output is
   worse than an admitted gap.
2. **Respect unverified paths.** Live permissions, transactions, idempotency, and PITR have
   never run against a database here. Describe them as unverified.
3. **Never bypass the migration guardrail.** `DROP TABLE`/`TRUNCATE`/`DROP DATABASE` are
   blocked under `db/migrations/` by design. Teardown belongs in `db/teardown/`.
4. **Never guess the schema.** It is specified in the DBA execution prompt.
5. **Keep server authority.** Price, role, and status come from the database, never the
   request body.
6. **One design-token source.** Change `frontend/src/theme/tokens.json`, never a component or
   the Tailwind config, and re-run `npm run verify`.
7. **Do not add a component library.** The design system is hand-built and mechanically
   verified.
8. **Initialise git** (`git init`) before any large change — there is no repository yet.

---

## Known Deviations and Gaps

- Four customer-scope statements (`LockedBookingTotal`, `PendingBooking`, `BookingForUser`,
  `PaymentByBooking`, plus three `idempotency_keys` writes) reach base tables the DBA prompt's
  `customer_role` grant list does not cover. The backend assumes a narrowly extended grant; the
  DBA phase must confirm it or convert them to DEFINER procedures.
- `staticcheck` is not installed, so that half of the OpenCode guardrail silently no-ops.
- `docker compose up`, real backups, and real PITR replays are unexercised — no Docker or
  MySQL in this environment.
- Codex CLI itself was not present on the authoring machine, so the `codex exec` invocations
  above are documented but untested. Substitute `claude` or `opencode` if Codex is unavailable.

---

**Last reviewed**: against the repository state described above. Verify with
`gofmt -l .`, `go vet ./...`, `npm run verify`, and `node .opencode/plugin/sqlGuard.test.mjs`
before trusting any claim in this file.
