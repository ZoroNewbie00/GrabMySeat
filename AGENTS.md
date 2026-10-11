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

One MySQL schema (`grabmyseat`) is reached through two `sqlx` pools — one per account
(`gms_customer`, `gms_admin`) — selected by the verified JWT role.
MySQL error **1044** is the intended enforcement mechanism for that separation: authorisation
lives in grants and stored routines, not in application `if` statements.

### Current State — Read Before Assuming

| Area | State |
|------|-------|
| Backend | Compiles; `gofmt`/`vet` clean; all packages pass `go test -v ./...`; all Tier 3 / wishlist endpoints implemented |
| Frontend | Builds cleanly via Turborepo (`npm run build`); all 9 test suites / 32 tests pass; SQL Inspector, 2FA, session manager, summaries & surge UI implemented |
| Database | **Schema written and live-verified.** `db/migrations/0001..0005` + bootstrap/security/seed exist; guardrails green (`node .opencode/plugin/sqlGuard.test.mjs` 29/29) |
| Monorepo | Turborepo pipeline (`apps/api`, `apps/web`, `packages/config`) clean; `turbo run build` and `turbo run test` green |
| Infra | `docker-compose.yml` valid YAML; never run here (no Docker) |
| Backup / PITR | `bash -n` clean; **never executed against a live server** |
| Git | Working tree clean and verified |

The schema is written in `db/migrations/` and must stay consistent with
`GRABMYSEAT_DBA_EXECUTION_PROMPT.md`. Do not invent migrations that guess at the spec; if the
spec is ambiguous, record the deviation (see [db/DBA_REPORT.md](db/DBA_REPORT.md)) instead of
resolving it silently.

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
├── apps/
│   ├── api/                              # Go + Gin REST backend
│   │   ├── cmd/api/main.go
│   │   └── internal/{auth,config,database,dberr,handlers,middleware,models,repository,sse}/
│   └── web/                              # React 18 + Tailwind frontend
│       ├── src/{components,context,hooks,lib,pages,services}/
│       └── package.json                  # @grabmyseat/web
├── packages/
│   └── config/                           # Shared configuration package
├── turbo.json                            # Turborepo task pipeline configuration
├── package.json                          # Monorepo workspaces definition
├── db/                                   # bootstrap, security, migrations/0001..0004, seed, tests/
│   └── migrations/                       # forward-only schema (see db/CLAUDE.md)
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
cd apps/api && gofmt -l . && go vet ./... && go build ./... && go test ./...
```

### Frontend change

```bash
cd apps/web && npm run build && npm test -- --watchAll=false
# Or from monorepo root:
npm run build
npm test
```

### Database change

```bash
codex exec -m gpt-5-codex -s read-only \
  "Read db/CLAUDE.md and GRABMYSEAT_DBA_EXECUTION_PROMPT.md.
   Review <change> against the deliberate trade-offs. Flag anything that would
   alter the isolation guarantees or the privilege model."
```

Database review is deliberately read-only by default: migrations are forward-only, and an
agent guessing at DDL produces authoritative-looking nonsense.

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
2. **Respect unverified paths.** The live evidence for the database layer is in
   `db/DBA_REPORT.md`; the post-report follow-up edits and the backup/PITR scripts have
   **never run against a database here**. Describe them as unverified.
3. **Never bypass the migration guardrail.** `DROP TABLE`/`TRUNCATE`/`DROP DATABASE` are
   blocked under `db/migrations/` by design. Teardown belongs in `db/teardown/`.
4. **Never guess the schema.** The DBA execution prompt is the spec; the written migrations
   must match it, and deliberate deviations are recorded in `db/DBA_REPORT.md`.
5. **Keep server authority.** Price, role, and status come from the database, never the
   request body.
6. **One design-token source.** Change `frontend/src/theme/tokens.json`, never a component or
   the Tailwind config, and re-run `npm run verify`.
7. **Do not add a component library.** The design system is hand-built and mechanically
   verified.
8. **Commit deliberately.** The working tree carries the DBA deliverables and the follow-up
   edits uncommitted; stage only intended files and inspect `git diff` first.

---

## Known Deviations and Gaps

- The **post-report follow-up** (holiday calendar + `fn_calculate_price`, `sp_record_login_attempt`
  / `sp_record_security_event`, 4-arg `sp_store_refresh_token` + Go family wiring, dberr 404
  mapping, Phase 2.3 admin DCL, 50/10 caps, `gms_app` removal) is written and compiles clean
  but has **not** been re-run against MySQL — see the follow-up section in `db/DBA_REPORT.md`.
- `staticcheck` is not installed, so that half of the OpenCode guardrail silently no-ops.
- `docker compose up`, real backups, and real PITR replays are unexercised — no Docker or
  MySQL in this environment.
- Codex CLI itself was not present on the authoring machine, so the `codex exec` invocations
  above are documented but untested. Substitute `claude` or `opencode` if Codex is unavailable.

---

**Last reviewed**: against the repository state described above. Verify with
`gofmt -l .`, `go vet ./...`, `npm run verify`, and `node .opencode/plugin/sqlGuard.test.mjs`
before trusting any claim in this file.
