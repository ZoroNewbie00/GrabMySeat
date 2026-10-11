---
description: Wipe the local GrabMySeat database, replay every migration in db/migrations/ in filename order, reload the seed data, and confirm the MySQL Event Scheduler is ON for the every-minute lock-expiry event. Refuses to run against anything but loopback and prints a before/after table-count summary.
---

# /demo-reset — rebuild the local database from scratch

Bring the local GrabMySeat database to a known-good state before a demo or a
viva rehearsal: empty schema, migrations applied in order, security grants in
place, seed data loaded, event scheduler live.

User arguments: `$ARGUMENTS`

## State of this repository right now

The repository now has a Go backend and four migrations under `db/migrations/` —
verify the disk rather than assuming. Nothing in this command may assume a
migration file, a seed file, a `Makefile` target or a Go binary already exists.
Where a step needs an artefact that is missing, **create it or report it as
missing** — never write as though it is there, and never fabricate its contents
in your output.

## Guardrail you are working inside

`.opencode/plugin/gms-guardrails.ts` refuses any write to a `*.sql` or `*.ddl`
file under a `db/migrations/` path segment when the proposed content contains
`DROP TABLE`, `TRUNCATE`, `DROP DATABASE` or
`DROP SCHEMA`. It also re-audits every file in `db/migrations/` on any Go write
under `backend/` and blocks that write if destructive SQL is present.

Two consequences you must respect:

1. **Migrations are forward-only.** Never add destructive SQL to
   `db/migrations/`, never edit an already-applied migration to change what it
   does, and never rename or delete migration files to force a replay. To retire
   a column, write a new numbered migration using `ALTER TABLE ... DROP COLUMN`.
2. **The teardown script does not belong in `db/migrations/`.** Create it at
   `db/teardown/reset_local.sql`. Outside that path segment the plugin no longer
   matches, which is exactly what the plugin's own rejection message tells you to
   do.

Understand what that means: once the teardown script sits in `db/teardown/`, the
guardrail is **not** protecting you. The loopback gate in step 2 is the real
control. If the gate cannot prove the target is local, you must stop.

## Step 0 — argument gate

- If `$ARGUMENTS` is empty, or contains `--dry-run` only, **do not touch the
  database**. Print the full plan: resolved DSN, resolved host, schema name, the
  ordered migration list you found on disk, the seed files you found, the event
  checks you will run, and the exact teardown SQL you *would* run. Then stop and
  ask for confirmation.
- To execute, the user must pass `RESET <schema>`, for example
  `RESET grabmyseat`. If the schema name after `RESET` differs from the schema
  resolved in step 1, stop and ask which one is correct.
- Refuse immediately, with exit code 2, if `$ARGUMENTS` contains `prod`,
  `production`, `staging`, `shared`, `demo-server` or any host that is not local.
  Do not negotiate this. Report the reason and stop.

## Step 1 — resolve the connection

Read the DSN from the environment, in this order, and state which one you used:

| Order | Variable | Why |
| --- | --- | --- |
| 1 | `DB_MIGRATOR_DSN` | `gms_migrator` is the only identity meant to run DDL. Never run migrations as `gms_customer` or `gms_admin`. |
| 2 | `MYSQL_DSN` / `DB_ADMIN_DSN` | fallback; say so in the report |
| 3 | `docker-compose.yml` `environment:` block | last resort for local credentials |

Parse out the **host**, **port** and **schema name** from the
`user:pass@tcp(host:port)/schema?params` form. Default schema is `grabmyseat`.
If no DSN is set, stop and tell the user which variable to export. Never
hard-code a password, and never print one — redact the password portion of any
DSN in your output.

Parse `multiStatements` and `interpolateParams` out of the DSN query string and
report them. Both must be absent or `false`: `multiStatements=true` would let a
stray `;` run a second statement, and `interpolateParams=true` would mean the
driver is interpolating instead of using server-side prepared statements.

## Step 2 — safety gate: loopback only

Refuse to proceed unless the resolved host is one of:

- `localhost`, `127.0.0.1`, `::1`, `[::1]`
- `host.docker.internal`
- the Docker Compose service name `mysql` or `db`, **and only after** you have
  read `docker-compose.yml` and confirmed its `ports:` entry for the MySQL
  service publishes to loopback, for example `"127.0.0.1:3306:3306"`. If the
  mapping is `"3306:3306"` with no host prefix, or the service has no published
  port at all, treat it as not provably local and refuse.

On refusal: print the resolved host, port and schema, state exactly which check
failed, print the safety gate text above, and exit with a non-zero status. Do
not fall back to a different host, do not try the root account, and do not ask
for confirmation that would let you proceed. This gate is absolute, because a
`DROP DATABASE` against a shared environment cannot be undone and `db/migrations/`
is forward-only by design.

Before wiping, if the `bookings` table has any rows, offer to take a backup first
and let the user choose: `mysqldump --single-transaction --routines --triggers
--events` into `db/backups/` (never into `db/migrations/`). Report the chosen
option; do not silently discard data.

## Step 3 — capture the "before" state

Run against the target schema, read-only:

```sql
SELECT TABLE_NAME, ENGINE, TABLE_ROWS
  FROM information_schema.TABLES
 WHERE TABLE_SCHEMA = DATABASE()
 ORDER BY TABLE_NAME;

SELECT COUNT(*) AS views    FROM information_schema.VIEWS    WHERE TABLE_SCHEMA = DATABASE();
SELECT COUNT(*) AS routines FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = DATABASE();
SELECT COUNT(*) AS triggers FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE();
SELECT COUNT(*) AS events   FROM information_schema.EVENTS   WHERE EVENT_SCHEMA = DATABASE();
```

`TABLE_ROWS` is an InnoDB **estimate**, not a count. Label it as such. For the
tables the demo actually depends on, take exact counts with individual
`COUNT(*)` queries: `users`, `movies`, `theatres`, `screens`, `shows`,
`show_seats`, `bookings`, `booking_seats`, `coupons`, `coupon_redemptions`,
`food_items`. Skip any table that does not exist and note it.

Also record `SELECT VERSION();`, `@@GLOBAL.event_scheduler`, and
`SHOW GRANTS FOR CURRENT_USER();` as a record of which identity you are about to
use.

## Step 4 — teardown

Create `db/teardown/reset_local.sql` (creating the directory if needed). Its only
content:

```sql
-- Local-only teardown for `make demo-reset` / /demo-reset.
-- NOT a migration. db/migrations/ is forward-only and is guarded by
-- .opencode/plugin/gms-guardrails.ts, which refuses DROP DATABASE there.
DROP DATABASE IF EXISTS `__SCHEMA__`;
```

Substitute the resolved schema name for `__SCHEMA__`. Add a one-line comment
naming the schema it targets so an operator can never run it blind. Do not add
`DROP TABLE` statements here — `DROP DATABASE` is sufficient and one statement
is easier to reason about.

Run it as the migrator identity. If that identity lacks the privilege, say so
explicitly, name the identity you fell back to, and stop if that identity is
`root` on a non-local host. A privilege failure is a finding to report, not
something to work around by granting more privileges.

## Step 5 — recreate the schema

```sql
CREATE DATABASE IF NOT EXISTS `__SCHEMA__`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;
```

`utf8mb4` is mandatory: movie overviews and reviews arrive from TMDB as
untrusted UTF-8, and a 3-byte charset would truncate them.

Then confirm the slate is genuinely clean: zero tables, zero routines, zero
views, zero triggers, zero events. If anything survives, stop and report it — a
surviving object means the teardown did not do what you think it did.

## Step 6 — replay migrations in filename order

List `db/migrations/*.sql`, sort lexicographically by filename, and print the
ordered list with each file's line count and first-line comment header. The
project's convention is zero-padded numeric prefixes, so lexicographic order is
also numeric order:

```
0001_schema.sql
0002_views.sql
0003_procedures.sql
0004_triggers.sql
0005_events_and_grants.sql
```

That list above is the **expected** order, not an inventory — substitute what is
actually on disk. If the directory is empty, say so and create nothing on the
student's behalf unless they asked for the migrations themselves; an empty
migrations directory means there is no schema to build, and inventing one is out
of scope for this command.

Apply each file in order as the migrator identity, one file per invocation, and
fail on the first error.

**`DELIMITER` is a client directive, not server syntax.** The `mysql` CLI
understands it; the golang-migrate MySQL driver does not, and it sends each
migration file as a single batch. Determine which runner this repository actually
uses — check for a `Makefile` target, a `migrate` invocation, or CI config — and:

- If the `mysql` client applies the files, `DELIMITER //` blocks work as written.
- If golang-migrate applies them, then any file containing `DELIMITER` is a real
  latent migration bug. Report the file and the line rather than quietly editing
  it, because a migration that only ever ran through the CLI has never been
  proven to replay through the driver.

Afterwards, if the migrator maintains `schema_migrations`, verify
`SELECT version, dirty FROM schema_migrations;` reports `dirty = 0`. A dirty
version means a half-applied migration; stop and report it.

If a migration fails, stop immediately, report the file, the line number, the
MySQL error number and the message, and state how many files applied
successfully. Do not skip the file and continue.

## Step 7 — grants

Apply `db/security.sql` (roles, MySQL users, `GRANT`/`REVOKE`) if it exists.
Report which of `customer_role`, `admin_role`, `gms_migrator`, `gms_customer` and
`gms_admin` were created or already existed.

Grants on `grabmyseat.*` survive the `DROP DATABASE` as orphans, and `CREATE ROLE`
has no `IF NOT EXISTS` form, so the script must be re-runnable in practice. Check
that it is before running it, and if it is not, report which statement breaks on
the second run instead of hand-editing grants around it.

Then verify the enforcement, and include the output:

```sql
SHOW GRANTS FOR 'gms_customer'@'%';
SHOW GRANTS FOR 'gms_admin'@'%';
```

The expected result is that `gms_customer` holds `SELECT` on public views and
`EXECUTE` on routines only, with no base-table write privilege anywhere.

## Step 8 — seed

Apply `db/seed/*.sql` in filename order, then confirm the row counts needed for
the demo are non-zero: at least one `cities`, one `theatres` row, `screens`,
`shows`, and `show_seats` rows for at least one show with a future start time.
If `show_seats` is empty and `sp_generate_shows` exists, call it rather than
inserting rows by hand.

Then assert the authentication invariant on the seeded users:

```sql
SELECT user_id, email, role,
       LEFT(password_hash, 7) AS hash_prefix,
       CHAR_LENGTH(password_hash) AS hash_len
  FROM users
 LIMIT 20;
```

Every `hash_prefix` must be `$2a$12$` or `$2b$12$` — bcrypt at cost 12. A row with
a `NULL`, empty or non-bcrypt value is a **plaintext-password defect**: stop,
report the `user_id`, and refuse to declare the reset successful. A `users`
table must never contain a column called `password`.

## Step 9 — prove the event scheduler is live

The every-minute expiry sweep `ev_release_expired_locks` does nothing at all if
`event_scheduler` is `OFF`, and it fails silently.

```sql
SELECT @@GLOBAL.event_scheduler;

SET GLOBAL event_scheduler = ON;          -- only if the value above is OFF

SELECT @@GLOBAL.event_scheduler;
SELECT EVENT_NAME, STATUS, INTERVAL_VALUE, INTERVAL_FIELD
  FROM information_schema.EVENTS
 WHERE EVENT_SCHEMA = DATABASE();
```

Required end state, all three must hold or the reset is not successful:

1. `@@GLOBAL.event_scheduler` is `ON`.
2. `ev_release_expired_locks` exists in the schema, with `STATUS = ENABLED`.
3. `INTERVAL_VALUE = 1` and `INTERVAL_FIELD = MINUTE`.

If the flag was `OFF` and you had to set it, say so plainly and add: the durable
fix is `--event-scheduler=ON` in the MySQL service `command:` in
`docker-compose.yml`, because `SET GLOBAL` does not survive a restart. Offer to
add that flag; do not add it without being asked.

If MySQL 8.0.21 or later is in use, optionally re-query after roughly 65 seconds
and report `LAST_EXECUTED` from `information_schema.EVENTS` to show the sweep
actually fired. Mark it as an optional extra, and skip it if it would stall.

## Step 10 — before/after summary

Re-run the step 3 queries. Print one table:

| Object | Kind | Before | After |
| --- | --- | --- | --- |
| `movies` | table | 42 | 42 |
| `show_seats` | table | 0 | 75480 |
| `bookings` | table | 11 | 6 |
| `v_seat_status` | view | 3 | 3 |
| `sp_lock_seats` | procedure | 0 | 1 |
| `trg_max_10_seats` | trigger | 0 | 1 |
| `ev_release_expired_locks` | event | 0 | 1 |

Mark exact counts as `exact` and `information_schema` estimates as `estimated`.
Print a totals line: total tables, total views, total routines, total triggers,
total events, and total rows in the demo-critical tables. Note every object that
existed before and is missing after — a lost routine or view is a migration
problem, and it must be stated, not absorbed into the totals.

## Step 11 — final assertions and exit status

Declare the reset successful only if all of these hold:

1. The loopback gate passed and you printed the host it approved.
2. Teardown left zero tables, views, routines, triggers and events.
3. Every migration file applied in filename order with zero errors.
4. `schema_migrations` is not dirty, if that table exists.
5. `SHOW GRANTS` output for both application identities was printed.
6. Every seeded user's password hash is bcrypt at cost 12.
7. `event_scheduler` is `ON` and `ev_release_expired_locks` is `ENABLED` at a
   1-minute interval.
8. The before/after summary was printed, with the before column populated.

Exit non-zero if any assertion fails. If everything passes, report in this shape:

```
demo-reset OK   schema=<name>  host=<host>  migrations=<n>  seed_files=<n>
tables=<n> rows=<n> event_scheduler=ON  ev_release_expired_locks=ENABLED/1 MINUTE
next: lock a seat, wait for the sweep, and run /verify-integrity
```

## Never do these

- Never write `DROP TABLE`, `TRUNCATE`, `DROP DATABASE` or `DROP SCHEMA` into
  `db/migrations/`.
- Never run any of it against a host you cannot prove is loopback.
- Never print a password, a DSN password segment, or a JWT signing key.
- Never skip a failing migration and carry on.
- Never edit an applied migration to make the reset pass.
- Never write a summary or notes Markdown file into the project; report here.