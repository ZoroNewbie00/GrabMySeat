# CLAUDE.md

Guidance for the database layer of GrabMySeat. Read this before editing anything under `db/`,
touching stored routines, or changing privilege grants.

## Status — Read This First

`db/migrations/` holds the written schema: `0001_schema.sql` (36 tables), `0002_views.sql`
(14 views), `0003_procedures.sql` (4 functions, 38 procedures, 2 events), `0004_triggers.sql`
(16 triggers). It was authored against
[`../GRABMYSEAT_DBA_EXECUTION_PROMPT.md`](../GRABMYSEAT_DBA_EXECUTION_PROMPT.md) (with
[`../GrabMySeat_DBMS_Mini_Project_Plan.md`](../GrabMySeat_DBMS_Mini_Project_Plan.md) as the
original authority), applied to a live MySQL 8, and verified there — see
[`DBA_REPORT.md`](DBA_REPORT.md) for the evidence, the decision record and the deliberate
deviations.

Apply order (what `db/apply.sh` runs):

```bash
db/bootstrap.sql                                  # once: schema + gms_migrator
db/migrations/0001..0004_*.sql                    # forward-only
db/security.sql                                   # ALWAYS after migrations (see below)
db/seed/seed.sql                                  # demo data
bash db/tests/verify.sh                           # 141 checks; needs a live MySQL
```

`security.sql` must run after every migration replay: MySQL discards a routine's grants when
the routine is dropped (`verify.sh` §14 proves both the wipe and the recovery).

Do **not** invent migrations that guess at the schema, and do not resolve an ambiguous spec
silently — record it as a deviation in `DBA_REPORT.md` instead.

`apps/api/internal/repository/queries.sql` is the **sqlc query source**, not a migration.

## Two Accounts, Least Privilege

| Account | Default role | Purpose |
|---------|--------------|---------|
| `gms_customer` | `gms_customer_role` | Bookings, seats, shows, payment |
| `gms_admin` | `gms_admin_role` | Reports, audit log, integrity checks |

One schema (`grabmyseat`), two accounts, two pools, zero overlap. The separation is enforced
**by MySQL grants and roles**, so an authorisation bug in Go surfaces as error 1044 rather
than as a privilege escalation.

For the customer role, prefer exposing **views and stored procedures** over base tables. A
view narrows the reachable columns; a base-table grant does not.

## Stored Routines That Matter

- **`sp_lock_seats(...)`** — the contention point. 10-minute hold via `SELECT ... FOR UPDATE`.
  Derives the price from the seat tier **inside** the transaction. Never accept a price from
  the caller.
- **`sp_check_integrity()`** — orphans, dangling seat references, and `price_paid` drift.
  Called by `/verify-integrity` and by the admin integrity endpoint.
- **`ev_release_expired_locks`** — an Event Scheduler event, **every minute**, freeing stale
  holds.

`SET GLOBAL event_scheduler = ON` does **not** survive a restart. The compose file passes
`--event-scheduler=ON` for exactly this reason. If holds are never auto-released, check this
first:

```sql
SHOW VARIABLES LIKE 'event_scheduler';   -- must be ON
SHOW EVENTS FROM grabmyseat;           -- ev_release_expired_locks must exist
```

## Deliberate Trade-Offs — Do Not "Fix" These

These are intentional and were made for teaching clarity. Changing them silently destroys
the point of the project.

1. **Snapshot denormalisation.** `booking_seats.price_paid` is stored, not joined live. It
   deliberately violates strict normalisation: the price at *lock* time must survive later
   tier-price changes. Trade-off: `sp_check_integrity()` must police the divergence.
2. **Views for privilege reduction.** Deliberately indirect. A base-table grant would be
   simpler and would defeat the demonstration.
3. **Isolation at `REPEATABLE READ`.** Chosen for InnoDB's locking behaviour, not by habit.
   `READ COMMITTED` would change what the oversell guarantee actually is.
4. **Event Scheduler instead of an application cron.** Chosen so the expiry mechanism is
   visible in the database, where a DBMS examiner can see it.

On the locking subtlety: an equality lookup against a `UNIQUE(show_id, seat_id)` index takes a
**record** lock, not a gap lock, so `REPEATABLE READ` gap locking does **not** protect that
path. The durable anti-oversell guarantee is the **unique constraint plus the locked
re-check** inside `sp_lock_seats`. Do not restate this as "gap locking prevents overselling".

## Migrations Are Forward-Only

`DROP TABLE`, `TRUNCATE`, `DROP DATABASE`, and `DROP SCHEMA` are **blocked by an OpenCode
guardrail** on any `*.sql` under a `db/migrations/` path segment
(`.opencode/plugin/gms-guardrails.ts`). It parses SQL with comments and quoted strings
stripped, so `-- DROP TABLE` and `'DROP TABLE'` are fine and will not trip it.
`ALTER TABLE ... DROP COLUMN` and `DROP INDEX` remain allowed. `DROP TEMPORARY TABLE`
inside a stored procedure is deliberately allowed too: those are session-local scratch
tables (`sp_generate_shows`, `sp_daily_revenue_report`) and hold no booking rows — see
`.opencode/plugin/README.md`.

To rebuild a local database, do not weaken the guardrail. Teardown SQL belongs in
`db/teardown/`, outside the matched path — this is what `/demo-reset` does.

## Backup and Recovery

Logical backup and binary-log PITR:

```bash
bash scripts/backup-mysqldump.sh --dry-run    # show what would run
bash scripts/backup-mysqldump.sh
bash scripts/pitr-restore.sh --help
```

`backup-mysqldump.sh` uses `--single-transaction` (consistent InnoDB snapshot, no table
locks) and **must** keep `--routines --triggers --events`; the schema lives in stored
procedures and Event Scheduler entries, so a dump without them is not a restorable backup.

`pitr-restore.sh` restores into a separate `<schema>_restore_drill` database and refuses
drill names that are not `_restore_drill`-suffixed, so a drill can never overwrite the live
schemas. It refuses `--server`-flavour dumps, which contain `CREATE DATABASE`.

Binlog prerequisite:

```sql
SHOW VARIABLES LIKE 'log_bin';   -- must be ON
SHOW BINARY LOGS;
```

Neither Docker nor MySQL was available when these scripts were written, so `docker compose up`,
a real backup, and a real PITR replay are **unexercised**. See
[`../docs/LOCAL_INFRASTRUCTURE.md`](../docs/LOCAL_INFRASTRUCTURE.md).

## Verification

```sql
CALL sp_check_integrity();
SELECT * FROM booking_seats WHERE price_paid <= 0;   -- must be empty
SHOW VARIABLES LIKE 'event_scheduler';
```

---

**Authority**: [`../GRABMYSEAT_DBA_EXECUTION_PROMPT.md`](../GRABMYSEAT_DBA_EXECUTION_PROMPT.md)
**Companion**: [../apps/api/CLAUDE.md](../apps/api/CLAUDE.md), [../.opencode/CLAUDE.md](../.opencode/CLAUDE.md)
