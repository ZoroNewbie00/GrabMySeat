---
description: >-
  Run sp_check_integrity() against the local GrabMySeat database and independently
  re-verify the three critical invariants: zero orphaned bookings, zero orphaned seat
  references, and zero bookings whose price_paid disagrees with the tier price at lock
  time. Fails loudly with a non-zero exit status and lists the offending row ids when
  any count is non-zero.
---

# /verify-integrity — prove the database is internally consistent

Run the integrity check and prove it independently. Then fail loudly: a non-zero
count is a defect, not a warning.

User arguments: `$ARGUMENTS`

Parse `$ARGUMENTS` for `--schema=<name>` (default `grabmyseat`),
`--json` (machine-readable output), and `--limit=<n>` for how many offending row
ids to list per check (default 50).

## State of this repository right now

`sp_check_integrity()` lives in `db/migrations/0003_procedures.sql` but may be
absent (fresh or partial apply). Handle both worlds:

- If the routine exists, call it. Then **still run the independent checks in
  step 4**. A checker that only trusts its own routine proves nothing; a routine
  that silently returns zero rows because a `UNION` arm was dropped is exactly
  the failure this command exists to catch.
- If it does not exist, report that as a finding, run the equivalent read-only
  `UNION ALL` queries from step 4 in its place, and mark the result
  `sp_check_integrity: MISSING` so it is visibly not the same evidence.

## Step 1 — resolve the connection

Prefer `DB_ADMIN_DSN`, then `DB_MIGRATOR_DSN`, then `MYSQL_DSN`. `gms_customer`
is not suitable — it has no `SELECT` on the operational tables and cannot see
this state at all. Redact passwords in every log line.

Check which identity actually holds `EXECUTE` on the routine:

```sql
SELECT GRANTEE, PRIVILEGE_TYPE
  FROM information_schema.SCHEMA_PRIVILEGES
 WHERE TABLE_SCHEMA = DATABASE()
   AND TABLE_NAME = 'sp_check_integrity'
   AND PRIVILEGE_TYPE = 'EXECUTE';
```

If no row is returned for the identity you connected with, that is itself a
finding: the routine is unreachable to the application, so
`GET /api/admin/integrity` cannot work. Report it, then continue with the
admin-pool checks, which is what you can actually prove.

## Step 2 — make the session read-only

Guarantee structurally that this command cannot mutate anything:

```sql
SET SESSION TRANSACTION READ ONLY;
SELECT @@SESSION.transaction_read_only;   -- must be 1
```

If `CALL sp_check_integrity()` then fails with **1792** (statement not allowed in
a read-only transaction), the routine performs a write, which is itself a defect
in an integrity checker. Report it, drop back to a normal session for the call
only, and keep every one of your own queries read-only.

## Step 3 — call the routine

```sql
CALL sp_check_integrity();
```

`sp_check_integrity` returns **one row per violated rule** and must return
**zero rows** on a healthy database. Print the result set verbatim, including
the column names, then print the row count. Zero rows is the pass condition; an
empty result with an unexpected column list is suspicious and worth a note.

## Step 4 — the three required checks, verified independently

Write these to `db/checks/integrity_checks.sql` so they are re-runnable and can
be shown in the viva. Do not put them in `db/migrations/`: they are not
migrations, they do not belong in the forward-only replay chain, and the
`gms-guardrails` plugin refuses destructive statements there in any case. These
queries contain no writes.

### Check A — orphaned bookings

A booking row with no parent, a booking with no user or no show, a booking line
pointing at a `show_seats` row from a different show, and a confirmed booking
with no seats.

```sql
SELECT 'BOOKING_WITHOUT_USER'  AS problem, b.booking_id AS row_id
  FROM bookings b LEFT JOIN users u ON u.user_id = b.user_id
 WHERE u.user_id IS NULL
UNION ALL
SELECT 'BOOKING_WITHOUT_SHOW', b.booking_id
  FROM bookings b LEFT JOIN shows s ON s.show_id = b.show_id
 WHERE s.show_id IS NULL
UNION ALL
SELECT 'BOOKING_SEAT_WITHOUT_SEAT', bs.show_seat_id
  FROM booking_seats bs LEFT JOIN show_seats ss ON ss.show_seat_id = bs.show_seat_id
 WHERE ss.show_seat_id IS NULL
UNION ALL
SELECT 'BOOKING_SEAT_WRONG_SHOW', bs.show_seat_id
  FROM booking_seats bs
  JOIN bookings b   ON b.booking_id = bs.booking_id
  JOIN show_seats ss ON ss.show_seat_id = bs.show_seat_id
 WHERE ss.show_id <> b.show_id
UNION ALL
SELECT 'CONFIRMED_WITHOUT_SEATS', b.booking_id
  FROM bookings b LEFT JOIN booking_seats bs ON bs.booking_id = b.booking_id
 WHERE b.status = 'CONFIRMED' AND bs.booking_id IS NULL
UNION ALL
SELECT 'MORE_THAN_10_SEATS', booking_id
  FROM booking_seats GROUP BY booking_id HAVING COUNT(*) > 10
UNION ALL
SELECT 'BOOKED_WITHOUT_CONFIRMED_BOOKING', ss.show_seat_id
  FROM show_seats ss
  LEFT JOIN booking_seats bs ON bs.show_seat_id = ss.show_seat_id
  LEFT JOIN bookings b ON b.booking_id = bs.booking_id AND b.status = 'CONFIRMED'
 WHERE ss.status = 'BOOKED' AND b.booking_id IS NULL;
```

Every arm must return zero rows. `BOOKED_WITHOUT_CONFIRMED_BOOKING` is the
double-booking detector: a seat marked `BOOKED` with no confirmed booking behind
it means the concurrency story failed. `BOOKING_SEAT_WRONG_SHOW` catches a
`booking_seats` row joining a seat from a different show, which no foreign key
expresses because `show_seats.show_id` is not part of the booking's key.

### Check B — orphaned seat references

```sql
SELECT 'SEAT_WITHOUT_SCREEN' AS problem, s.seat_id AS row_id
  FROM seats s LEFT JOIN screens sc ON sc.screen_id = s.screen_id
 WHERE sc.screen_id IS NULL
UNION ALL
SELECT 'SHOW_SEAT_WITHOUT_SEAT', ss.show_seat_id
  FROM show_seats ss LEFT JOIN seats s ON s.seat_id = ss.seat_id
 WHERE s.seat_id IS NULL
UNION ALL
SELECT 'SHOW_SEAT_WITHOUT_SHOW', ss.show_seat_id
  FROM show_seats ss LEFT JOIN shows sh ON sh.show_id = ss.show_id
 WHERE sh.show_id IS NULL
UNION ALL
SELECT 'LOCK_WITHOUT_OWNER', ss.show_seat_id
  FROM show_seats ss LEFT JOIN users u ON u.user_id = ss.locked_by
 WHERE ss.status = 'LOCKED'
   AND (ss.locked_by IS NULL OR ss.locked_until IS NULL OR u.user_id IS NULL)
UNION ALL
SELECT 'LOCK_WITHOUT_PENDING_BOOKING', ss.show_seat_id
  FROM show_seats ss
  LEFT JOIN bookings b ON b.user_id = ss.locked_by
                       AND b.show_id = ss.show_id
                       AND b.status = 'PENDING'
 WHERE ss.status = 'LOCKED'
   AND ss.locked_until >= NOW()
   AND b.booking_id IS NULL;
```

Every arm must return zero rows. Note the difference between the last two: a
`LOCKED` row whose `locked_until` has already passed is **not** an orphan — the
once-a-minute sweep simply has not reached it yet, and that is exactly why the
read path goes through `v_seat_status` and computes `effective_status`. Do not
report stale-but-live locks as a defect, and do not let a genuine `LOCKED` row
whose owner has a `PENDING` booking hide behind an expired `locked_until`.

### Check C — price_paid against the tier price at lock time

This is the subtle one, and a naive version of it produces false positives.

`booking_seats.price_paid` is a **deliberate snapshot** taken at lock time. It is
allowed — intended, even — to differ from the price of a seat sold later, and an
admin repricing a screen legitimately makes `show_seats.price` differ from every
booking already taken. Pick the comparator that the schema actually supports; do
not run an unfiltered comparison and call a non-zero result a defect.

**C1a** — if `show_seats` records when a price last changed (for example a
`price_updated_at` column), compare only bookings taken at or after that moment:

```sql
SELECT bs.booking_id, bs.show_seat_id, bs.price_paid, ss.price
  FROM booking_seats bs
  JOIN show_seats ss ON ss.show_seat_id = bs.show_seat_id
  JOIN bookings   b  ON b.booking_id   = bs.booking_id
 WHERE bs.price_paid <> ss.price
   AND ss.price_updated_at <= b.created_at;
```

Every row returned is a real mismatch: the seat price had not changed since the
booking was created, so the snapshot must equal it exactly. Report the filter you
applied in the output — a check with an undisclosed filter is not evidence.

**C1b** — if no such column exists, you cannot distinguish corruption from
repricing. Run the unfiltered comparison:

```sql
SELECT bs.booking_id, bs.show_seat_id, bs.price_paid, ss.price
  FROM booking_seats bs
  JOIN show_seats ss ON ss.show_seat_id = bs.show_seat_id
 WHERE bs.price_paid <> ss.price;
```

Report the count, label the check `advisory`, and state plainly that each row may
be legitimate repricing rather than corruption, and that recording a
price-updated timestamp is the fix that would make this check decisive. Do not
quietly declare it clean, and do not weaken the comparison until it passes.

Then the derivation check, which has no false-positive problem:

```sql
-- C2: the frozen seat price itself must equal the tier price function
SELECT ss.show_seat_id, ss.price, fn_calculate_price(ss.show_id, st.tier_id)
  FROM show_seats ss
  JOIN seats st ON st.seat_id = ss.seat_id
 WHERE ss.price <> fn_calculate_price(ss.show_id, st.tier_id);

-- C3: arithmetic sanity that CHECK constraints already mostly cover
SELECT COUNT(*) FROM show_seats     WHERE price <= 0;
SELECT COUNT(*) FROM booking_seats  WHERE price_paid <= 0;
SELECT COUNT(*) FROM seat_tiers     WHERE price_multiplier <= 0;
```

`fn_calculate_price(show_id, tier_id)` must exist; if it does not, reconstruct the
same value from `shows.base_price`, `seat_tiers.price_multiplier` and the matching
`pricing_rules` row, or skip C2 and report it as not checkable. Never guess a
price formula.

**Check D — booking totals**, as an additional rule. Compare
`bookings.total_amount` against the sum of its `booking_seats.price_paid` plus
`booking_food` lines minus the coupon discount. If the exact formula is not yet
final in the schema, report the rule as `NOT CHECKABLE` rather than inventing a
tolerance or asserting a number.

## Step 5 — run it with a real exit status

Preferred: create a small Go runner at `backend/cmd/verify-integrity/main.go` that
connects with `DB_ADMIN_DSN`, sets the session read-only, runs every check,
prints the report table, and calls `os.Exit(1)` if any count is non-zero. Keep it
static SQL with bound parameters, no concatenation, no ORM. Note that a Go write
under `backend/` triggers a read-only audit of `db/migrations/` in
`.opencode/plugin/gms-guardrails.ts` — if a destructive statement has crept in
there, the audit blocks the Go write and the correct response is to replace it
with `ALTER TABLE ... DROP COLUMN`, not to bypass the plugin.

```bash
go run ./cmd/verify-integrity
```

Fallback when Go is unavailable: run the checks with the `mysql` client in
`--batch` mode. In that case the exit status is derived from the counts you
computed, not returned by the client, and you must say that in the output.

## Step 6 — output

```
integrity check   schema=grabmyseat  identity=gms_admin  read_only=1
sp_check_integrity: 0 rows

check                                  count  status
BOOKING_WITHOUT_USER                        0  pass
BOOKING_WITHOUT_SHOW                        0  pass
BOOKING_SEAT_WITHOUT_SEAT                   0  pass
BOOKING_SEAT_WRONG_SHOW                     0  pass
CONFIRMED_WITHOUT_SEATS                     0  pass
MORE_THAN_10_SEATS                          0  pass
BOOKED_WITHOUT_CONFIRMED_BOOKING            0  pass
SEAT_WITHOUT_SCREEN                         0  pass
SHOW_SEAT_WITHOUT_SEAT                      0  pass
SHOW_SEAT_WITHOUT_SHOW                      0  pass
LOCK_WITHOUT_OWNER                          0  pass
LOCK_WITHOUT_PENDING_BOOKING                0  pass
PRICE_PAID_MISMATCH                         0  pass   (filter: price_updated_at <= created_at)
SHOW_SEAT_PRICE_VS_FN_CALCULATE_PRICE       0  pass
NON_POSITIVE_PRICES                         0  pass
BOOKING_TOTAL_MISMATCH                      0  pass

RESULT: PASS   (16 checks, 0 violations)
exit 0
```

On failure, print the same table with `fail` in the status column, then every
offending row id grouped by check — `booking_id`, `show_seat_id`, `seat_id`,
`user_id` or `coupon_id` as the check reports — up to `--limit`, followed by
"and N more". Then state the single most likely root cause, ranked against the
others. On failure, end with `RESULT: FAIL` and a non-zero exit status.

`LOCK_WITHOUT_OWNER` and `BOOKED_WITHOUT_CONFIRMED_BOOKING` are the two that
matter most: the first means a lock exists with nobody to release it, the second
means a seat was sold with no confirmed booking behind it. If either is non-zero,
say in your summary that the concurrency guarantee has been broken, because it
has.

## Never do these

- Never repair, delete or update a row to make the check pass. This command
  reports; it does not fix. Suggest the fix, do not apply it.
- Never report PASS from the routine alone when the independent checks disagree.
- Never add destructive SQL to `db/migrations/`, and never write any write
  statement into `db/checks/integrity_checks.sql`.
- Never hard-code or print a database password.
- Never fabricate a count. Report what the database returned, including zeros.
- Never write a summary or notes Markdown file into the project; report here.