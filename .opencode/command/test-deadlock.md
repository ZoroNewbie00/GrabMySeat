---
description: Write and run a Go concurrency harness that fires N concurrent transactions at sp_lock_seats with deliberately overlapping seat sets to prove the consistent-lock-ordering fix, then provoke a real MySQL 1213 deadlock with opposite-order raw locking reads. Reports deadlock occurrence, per-goroutine success/failure split, per-attempt lock hold times measured on the MySQL clock, and the retry-with-backoff outcome.
---

# /test-deadlock — prove the locking design, then break it on purpose

Two jobs, in this order:

1. **Prove the fix.** Fire N concurrent `sp_lock_seats` calls with overlapping
   seat sets, passing the seat ids in deliberately shuffled order. Count deadlocks.
   The correct answer is **zero**, and that is the interesting result.
2. **Provoke the failure mode.** Reproduce a real MySQL error **1213** deadlock
   with two hand-written transactions that lock the same rows in *opposite*
   order, then show the retry-with-backoff recovery.

User arguments: `$ARGUMENTS`

Parse `$ARGUMENTS` for overrides: `N=<n>` worker count (default 50),
`seats=<n>` seats per request (default 2), `phase=1|2|3|all` (default `all`),
`timeout=<seconds>` (default 120).

## State of this repository right now

There are **no Go files at all** and `backend/` is empty. There are no migration
files and no seed data. You are writing the harness from nothing. Do not
reference a `Pools`, a config loader, an existing repo package or a test helper
as though it exists — if you want one, create it in this run, and keep it
minimal and self-contained so it can be deleted afterwards.

Two OpenCode plugin interactions to expect:

- `.opencode/plugin/gms-guardrails.ts` runs `gofmt` and then `staticcheck` on any
  Go write under `backend/`. It never blocks. Do not fight the reformatting.
- That same plugin **blocks** Go writes under `backend/` while any file in
  `db/migrations/` contains destructive SQL. If a Go write is refused, fix the
  migration (use `ALTER TABLE ... DROP COLUMN`) rather than routing around the
  guard.

## Step 1 — preconditions, checked and reported

Report each as PASS or FAIL with the evidence. If a precondition fails, say
which one and stop; do not silently create half the schema to make the test run.

```sql
SELECT VERSION();                                    -- 8.0.16 or later
SHOW VARIABLES LIKE 'event_scheduler';              -- ON
SHOW EVENTS FROM grabmyseat;                        -- ev_release_expired_locks, 1 MINUTE
SELECT ROUTINE_NAME FROM information_schema.ROUTINES
 WHERE ROUTINE_SCHEMA = DATABASE() AND ROUTINE_NAME IN ('sp_lock_seats','sp_release_expired_locks');
SELECT COUNT(*) FROM shows WHERE status = 'SCHEDULED' AND show_datetime > NOW();
SELECT COUNT(*) FROM users WHERE role = 'CUSTOMER';
```

The worker count matters: `sp_lock_seats` enforces **one active `PENDING`
booking per user per show**, so N concurrent callers must be N distinct users or
the test measures the wrong rule. If fewer than N `CUSTOMER` rows exist, create
them through `sp_register_user` on the customer pool — never by inserting rows
into `users` directly, and never with a plaintext password; generate a bcrypt
cost-12 hash in Go first.

Also record, for the report:

```sql
SHOW VARIABLES LIKE 'innodb_deadlock_detect';        -- expected ON
SHOW VARIABLES LIKE 'innodb_lock_wait_timeout';      -- expected 5 in this project
```

## Step 2 — create the module and the harness

If `backend/go.mod` does not exist, create it with `go mod init` using the
module path from `docker-compose.yml` or `package.json` if either names one;
otherwise pick one and state it. Add only what the harness needs:
`github.com/jmoiron/sqlx` and `github.com/go-sql-driver/mysql`.

Create `backend/tests/deadlock_harness_test.go` as a normal Go test so it runs
under `go test -race -count=1 -v ./tests/ -run 'TestDeadlock'`.

Read both DSNs from the environment (`DB_CUSTOMER_DSN` for `sp_lock_seats`,
`DB_ADMIN_DSN` for setup reads), fail loudly if either is unset, and redact
passwords in any log line. Use two pools, mirroring the production design. All
SQL is static text with bound parameters — no string concatenation, no `fmt`
into a query body, no ORM. Use a per-statement context timeout shorter than
`innodb_lock_wait_timeout` so a stuck lock fails fast instead of hanging the
suite.

## Step 3 — pick the fixtures

Through the admin pool, choose one `SCHEDULED` show starting in the future with
at least 6 `AVAILABLE` `show_seats`, ordered by `seat_id`. Print the `show_id`
and the chosen `seat_id` values.

To reset state between phases, use the project's own procedures — `UPDATE
show_seats SET status = 'AVAILABLE' ...` fights `trg_seat_status_guard`, and the
guard is doing its job. Backdate `locked_until` and call
`sp_release_expired_locks()`, or call `sp_release_my_lock` for that user. If a
raw reset is genuinely unavoidable, run it as the migrator identity and report
whether the trigger allowed it; a refusal here is a finding worth putting in the
report, not an obstacle to route around.

## Step 4 — measurement, fixed for every attempt

For **every** attempt, in every phase, record one row:

| Field | Source |
| --- | --- |
| `phase`, `worker`, `user_id` | harness |
| `seat_set` | harness, as sent to the procedure |
| `outcome` | `success`, `seat_unavailable`, `deadlock`, `lock_timeout`, `duplicate`, `other` |
| `mysql_errno` | driver error number |
| `hold_ms` | **MySQL clock**: `SELECT NOW(6)` right after the locking read returns, again immediately before `COMMIT` or `ROLLBACK`; difference in milliseconds |
| `elapsed_ms` | application wall clock around `BEGIN`..`COMMIT`/`ROLLBACK` |
| `retries` | attempts after the first |

`hold_ms` is the answer to "how long did this attempt hold its locks", and it
must come from the database. Never compare `locked_until` against a Go clock:
the project decides every lock with MySQL `NOW()` exclusively, and an
application-clock comparison is a bug you would be demonstrating rather than
testing. Label `elapsed_ms` as the application clock so the two are not confused.

## Step 5 — Phase 1: N goroutines, overlapping sets, shuffled order

Each worker calls `sp_lock_seats(p_user_id, p_show_id, p_seat_ids)` on its own
connection, inside its own transaction, with seat ids serialised to a JSON array
and **randomly shuffled per worker** — half the workers request the same pair,
half request an overlapping pair, so the sets intersect.

Report, as a table plus one sentence of interpretation:

- goroutines started, succeeded, failed
- failure breakdown by `mysql_errno`: 45000 seat unavailable, 1213 deadlock, 1205
  lock wait timeout, 1062 duplicate key, other
- **deadlocks observed** — expected **0**
- `hold_ms` and `elapsed_ms` min / median / max
- final state: `SELECT COUNT(*) FROM show_seats WHERE show_id = ? AND status = 'LOCKED'`
  equals the size of exactly one winning request

If any 1213 appears in this phase, say so prominently and stop treating the
locking design as correct. Either `sp_lock_seats` is not sorting by `seat_id`
before taking locks, or the request is not reaching the procedure as a JSON
array. Quote the relevant lines.

Baseline for comparison: also run all N workers against the **same single seat**,
where exactly one must succeed and N-1 must receive the named-seat 45000.

## Step 6 — Phase 2: provoke a real 1213 on purpose

`sp_lock_seats` cannot deadlock, because it sorts. To show what the sort prevents
you must go around it, deliberately and openly, with two explicit transactions on
two connections:

- T1: `BEGIN`; locking read on `{a}`; signal; locking read on `{b}`; signal;
  `COMMIT`.
- T2: `BEGIN`; locking read on `{b}`; signal; locking read on `{a}`; signal;
  `COMMIT`.

Use channels as the barriers so both transactions hold one row before either
requests the second — that makes the cycle deterministic instead of hoping for a
race. Run both orderings, because which transaction becomes the victim is
InnoDB's decision and *that* is worth reporting.

Immediately after the failure:

```sql
SHOW ENGINE INNODB STATUS;     -- the "LATEST DETECTED DEADLOCK" section
```

Extract and print it. It names both transactions, the rows each held and the
rows each wanted. That transcript belongs in the report.

Report: which transaction took the victim role, its error number, the
`hold_ms` before the rollback, and confirmation that the victim's partial work
left no trace — `SELECT COUNT(*) FROM bookings WHERE status = 'PENDING'` for that
user is unchanged and no `show_seats` row carries that user as `locked_by`.

## Step 7 — Phase 3: retry with backoff

Wrap the opposite-order attempt in a retry loop and report it honestly:

- retry only on **1213** and **1205**
- `ROLLBACK` completely before every retry — never retry inside the aborted
  transaction
- exponential backoff with jitter: `sleep = 20ms << attempt`, ±25% jitter, at
  most 3 attempts (the plan allows one automatic retry in production; the extra
  attempts here are for demonstration, and say so)
- on retry, use the **same** lock order every time — that is the actual fix
- `sp_lock_seats` is retry-safe because its `DECLARE EXIT HANDLER FOR
  SQLEXCEPTION` rolls back before the error surfaces, so a retry starts clean.
  State this explicitly, and also state the general rule from the plan: never
  retry a non-idempotent action without an idempotency key.

Report: attempts per worker, the sleep actually taken, the errno that triggered
each retry, and the final outcome.

## Step 8 — run it and verify

```bash
go test -race -count=1 -v ./tests/ -run TestDeadlock
```

Run from `backend/`. Then, still connected:

```sql
CALL sp_check_integrity();
```

Expect **zero rows**. Non-empty means the run produced an inconsistent state;
report the problem rows verbatim and treat the run as failed.

Report the pass/fail table:

| Assertion | Expected | Result |
| --- | --- | --- |
| Phase 1 deadlocks | 0 | |
| Phase 1 winners on identical seat | exactly 1 | |
| Phase 1 losers carry the named seat id | 45000 | |
| Phase 1 `show_seats` LOCKED count for the show | size of one winning request | |
| Phase 2 deadlocks provoked | exactly 1 of 2 transactions | |
| Phase 2 victim leaves no partial state | no trace | |
| Phase 3 retry succeeds | within 3 attempts | |
| `sp_check_integrity()` rows | 0 | |
| Double bookings | 0 | |

Exit non-zero if any row fails. Print the actual numbers — never an expected
value dressed up as an observed one, and never "should be fine".

## Step 9 — explain the lock-ordering fix, in writing

After the run, and as prose in your reply rather than as a file in the project,
explain:

1. A deadlock is a **cycle in the wait-for graph**. Name the cycle you just
   observed from the `LATEST DETECTED DEADLOCK` transcript.
2. Ordering every lock acquisition by a **total order** over the requested rows —
   ascending `seat_id` — means no cycle can form, because every waiter is waiting
   on a strictly later row than any holder behind it. Say why "usually does not
   deadlock" is a weaker claim than "cannot deadlock here", and why that
   distinction matters for a viva.
3. InnoDB detects the cycle, picks a **victim** (usually the transaction with the
   least work) and rolls it back entirely. Nothing partial commits; that is why
   error 1213 is an availability event, not a correctness event.
4. Deadlock is not the only contention failure: **1205** is
   `innodb_lock_wait_timeout` expiring, which is a capacity signal rather than an
   ordering bug. Distinguish them.
5. The second defence is short transactions: the lock window is ten minutes of
   *elapsed display time*, but the transaction itself should only span the
   locking read, the update and the insert.
6. What changes under `READ COMMITTED`: fewer gap locks, so fewer deadlock
   candidates, but the record lock on the existing `show_seats` row plus
   `UNIQUE (show_id, seat_id)` still prevent the double booking. Be precise that
   a unique-index equality lookup takes a record lock, not a gap lock.

## Never do these

- Never fabricate a result, an error code or an `EXPLAIN` outcome. If a value is
  environment-dependent, label it "expected, verify on your instance".
- Never build SQL by concatenation, and never reach for an ORM.
- Never hard-code a database password or print one.
- Never modify `sp_lock_seats` to make a test pass.
- Never add destructive SQL to `db/migrations/`.
- Never write a summary or notes Markdown file into the project; report here.