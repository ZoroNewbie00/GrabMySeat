# GrabMySeat Local Infrastructure

How the containers, networks, backups and recovery drills fit together, and how to
prove each of them works. Companion to `docker-compose.yml`,
`scripts/backup-mysqldump.sh` and `scripts/pitr-restore.sh`.

This stack is a **local development and teaching** stack. There is no TLS, no
secrets manager and no replication here, because the graded artefact is the
database. Everything below is sized for a laptop on one desk.

**Platform note.** The two scripts are POSIX-ish **bash**, not Windows batch. On
Windows run them under **WSL** (`wsl bash scripts/backup-mysqldump.sh`) or
**Git Bash**, and keep LF line endings. If `bash` reports `bad interpreter` or
`$'\r': command not found`, the file has CRLF endings: run `dos2unix` on it, or
add `*.sh text eol=lf` to `.gitattributes`.

---

## 1. What is in the box

| File | Role |
| --- | --- |
| `docker-compose.yml` | MySQL 8 + Kafka (KRaft), two networks, four named volumes, optional `app` profile for backend/frontend |
| `scripts/backup-mysqldump.sh` | Logical backup of the schemas, gzipped, verified, rotated |
| `scripts/pitr-restore.sh` | Point-in-time recovery drill into a throwaway database |
| `docs/LOCAL_INFRASTRUCTURE.md` | This document |

Bring the stack up with:

```bash
docker compose up -d                 # data services only
docker compose --profile app up -d   # plus the Go API and the Vite dev server
```

---

## 2. The network isolation model

Two networks, joined by nothing except the application containers.

```
                     gms-edge (default bridge, has internet)
   ┌──────────────────────────────────────────────┐
   │  backend  ──► TMDB API (egress)              │
   │  frontend                                     │
   └───────────────┬──────────────────────────────┘
                   │ container-to-container only
   ┌───────────────▼──────────────────────────────┐
   │  gms-data   internal: true                    │
   │  no default route, no DNS to the internet     │
   │                                              │
   │   mysql  ◄── backend        kafka ◄── backend│
   │   127.0.0.1:3306                127.0.0.1:9092
   └──────────────────────────────────────────────┘
```

`gms-data` is declared `internal: true`. Containers attached to it get **no route
to anything off the machine**, so:

- **MySQL cannot be used as an exfiltration channel.** A bug in a trigger, an
  `INTO OUTFILE`, or anything that shells out has nowhere to send data. If the
  backend is compromised by SQL injection, there is no second hop out.
- **The database cannot be used as a downloader.** No patch fetch, no
  `curl | sh` from a rogue image tag, no DNS tunnelling. The only egress path is
  `gms-edge`, and only the backend and frontend are on it.
- **No accidental internet dependency.** A query that tries to reach a remote
  host fails instantly instead of hanging for the DNS timeout, which matters when
  the demo venue Wi-Fi is bad.
- **Container compromise cannot reach the LAN** the way a bridged container could.

The data services do not need egress: MySQL has no external dependencies at
all (its schema comes from running `db/migrations/` against it, not from a bind
mount), and Kafka is a single KRaft node with no external brokers. Everything
that *does* need the internet (the TMDB import) runs in the backend, which is
deliberately on both networks.

### Published ports are loopback-only

```yaml
ports:
  - "127.0.0.1:3306:3306"      # MySQL
  - "127.0.0.1:9092:29092"     # Kafka, host-facing listener
```

`"3306:3306"` would publish on `0.0.0.0`, i.e. on every interface the laptop
owns: Ethernet, campus Wi-Fi, a hotel hotspot. Any device on that network could
then talk to MySQL directly, and the dev-default passwords in
`docker-compose.yml` are the first thing anyone would guess. Binding to
`127.0.0.1` means only processes on this machine can connect. Docker Desktop
still forwards the port out of its Linux VM, so DBeaver, Workbench, `mysql.exe`
and the backup scripts on the host all keep working.

Kafka uses two listeners because advertised addresses differ per side:
containers use `kafka:9092`, host tools use `127.0.0.1:9092`. The host-facing
listener listens on `29092` inside the container and is published on host port
`9092`, so both sides type `9092`.

---

## 3. Verifying the isolation actually works

Run these; every one of them should produce the stated result. This is a viva
answer, so it is worth being able to do it live.

```bash
# 1. The network really is internal, and really is a bridge.
docker network inspect grabmyseat_data --format '{{.Internal}} {{.Driver}}'
#   -> true bridge

# 2. MySQL has no default route at all.
docker compose exec mysql sh -c 'ip route'
#   -> only the 172.x subnet route; NO "default via ..." line

# 3. No DNS to the outside world, from a container on that network.
docker run --rm --network grabmyseat_data busybox:1.36 nslookup example.com
#   -> nslookup: can't resolve 'example.com'

# 4. No raw IP egress either.
docker run --rm --network grabmyseat_data busybox:1.36 ping -c1 -W2 8.8.8.8
#   -> ping: connect: Network is unreachable

docker run --rm --network grabmyseat_data busybox:1.36 wget -q -O- -T3 http://example.com
#   -> wget: bad address / connection refused, non-zero exit

# 5. But MySQL and Kafka talk to each other's network just fine, and the published
#    port still reaches the container.
docker compose exec mysql mysqladmin ping -h127.0.0.1 -uroot -p"$MYSQL_PWD"
#   -> mysqld is alive
docker compose exec kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server 127.0.0.1:9092 --list
#   -> (empty list is fine: no topics created yet)

# 6. The application network does have egress (this is the contrast case).
docker run --rm --network grabmyseat_edge busybox:1.36 nslookup example.com
#   -> resolves, proving the isolation in (3) and (4) is the network's doing
```

Then prove the port binding from **outside** the container:

```bash
# 7. It is bound to loopback, not 0.0.0.0.
netstat -ano | findstr ":3306"          # Windows
ss -ltnp | grep 3306                    # Linux / WSL
#   -> 127.0.0.1:3306  LISTENING
#   -> there must be NO 0.0.0.0:3306 or [::]:3306 line

# 8. Reachable from this machine ...
Test-NetConnection 127.0.0.1 -Port 3306        # Windows
mysql -h 127.0.0.1 -P 3306 -u root -p           # Linux / WSL / Git Bash
#   -> TcpTestSucceeded : True  /  mysql> prompt

# 9. ... and NOT from another machine on the same network. From a phone or a
#    second laptop, using this machine's LAN address:
#   ping <this-machine-lan-ip>          # first: does the host answer at all?
#   Test-NetConnection <this-machine-lan-ip> -Port 3306
#   -> TcpTestSucceeded : False
#    (3306 refuses; if 445 or 3389 answers, the host is up and the binding works)
```

If step 9 answers, something published the port on all interfaces. Check
`docker compose ps` for a `0.0.0.0:3306->` column value.

---

## 4. MySQL configuration that the feature set depends on

| Setting | Value | Why this project needs it |
| --- | --- | --- |
| `--event-scheduler=ON` | on | `ev_release_expired_locks` runs **every minute** and frees 10-minute seat locks. `SET GLOBAL` is lost on restart, and after a restart the scheduler is silently off. |
| `--innodb-lock-wait-timeout=15` | 15 s | The 10-minute hold is a *value* (`show_seats.locked_until`), never a long row lock: `sp_lock_seats` commits in milliseconds. The wait timeout sits below the hold window and above a real transaction, so a losing race returns error 1205 fast instead of hanging an HTTP thread for 10 minutes. Go maps 1205/1213 to HTTP 409 and retries once. |
| `--log-bin` + `--server-id=1` | on | Binary logging is the input to `scripts/pitr-restore.sh`. Without it there is no point-in-time recovery at all. |
| `--binlog-format=ROW` | ROW | Replaying a reseed or an admin catalogue edit would be unsafe in STATEMENT format. ROW gives row-level fidelity. |
| `--binlog-expire-logs-seconds=604800` | 7 days | The recovery window. Longer retention means more disk; shorter means the drill in section 6 fails. |
| `--sync-binlog=1`, `--innodb-flush-log-at-trx-commit=1` | on | Survives a power cut with nothing lost, which is the honest setting for a project about transactional correctness. Both at `0` is roughly an order of magnitude faster and unacceptable here. |
| `--local-infile=0` | off | No client-driven file reads through the server. |
| `--slow-query-log=ON`, `--long-query-time=0.5` | on | Feeds the `EXPLAIN` before/after evidence for the report. |
| `sql_mode` | image default | Left alone on purpose: `ONLY_FULL_GROUP_BY` and `STRICT_TRANS_TABLES` are the MySQL 8 defaults and relaxing them to make a failing INSERT pass defeats the point. |

Before every demo:

```sql
SHOW VARIABLES LIKE 'event_scheduler';        -- ON
SHOW VARIABLES LIKE 'log_bin';                -- ON
SHOW EVENTS FROM grabmyseat;                  -- ev_release_expired_locks
SHOW VARIABLES LIKE 'innodb_lock_wait_timeout';-- 15
```

---

## 5. Backups

### 5.1 What one run does

`scripts/backup-mysqldump.sh` writes one gzipped dump per schema, per run:

```bash
export MYSQL_PWD='...'          # or MYSQL_DEFAULTS_EXTRA_FILE=~/.my.cnf (chmod 600)
bash scripts/backup-mysqldump.sh --target schema
# backups/db/gms-backup-20261004T181500Z-grabmyseat-schema.sql.gz
```

Flags that are not optional for this project:

| Flag | Consequence if dropped |
| --- | --- |
| `--single-transaction` | Table locks during the dump; the demo locks up. |
| `--routines` | **The restore cannot book.** `sp_lock_seats`, `sp_confirm_booking`, `sp_cancel_booking`, `sp_release_expired_locks`, `sp_check_integrity`, `fn_calculate_price`, `fn_refund_amount` all vanish. |
| `--events` | `ev_release_expired_locks` disappears and expired 10-minute locks are never released. Note `event_scheduler` itself is *not* in a dump: it lives in `docker-compose.yml`. |
| `--triggers` | `trg_max_10_seats` (the 10-seat limit), the audit triggers and the seat-status guard disappear. |
| `--set-gtid-purged=OFF` | mysqldump tries to write `gtid_purged` and fails on a server with no GTID history. |
| `--hex-blob` | Binary/JSON columns get escaped and can round-trip as corrupted bytes. |
| `--no-tablespaces` | Without the `PROCESS` privilege the dump aborts on `INNODB_TABLESPACES`. |

The script then verifies each file (non-empty, `gzip -t` passes, contains
`CREATE TABLE`), warns if `sp_lock_seats` / `sp_release_expired_locks` /
`sp_check_integrity` / `ev_release_expired_locks` are missing, and refuses to run
against a non-loopback host without `--allow-remote`. Writes are atomic
(temporary file, then `mv`), and the retention sweep only deletes files matching
its own `gms-backup-*.sql.gz` pattern.

### 5.2 Two dump flavours

| Flavour | Command | Contains | Use for |
| --- | --- | --- | --- |
| `server` | `--target server` | `CREATE DATABASE` + `USE` | Disaster recovery onto an empty server. |
| `schema` | `--target schema` | Tables, routines, triggers, events, data; no `CREATE DATABASE` | The base for `scripts/pitr-restore.sh`, because a `server` dump would recreate live-named databases on the drill server. The drill refuses a `server` dump outright, with no override flag. |

### 5.3 Recommended schedule

| When | Command | Retention |
| --- | --- | --- |
| Hourly | `scripts/backup-mysqldump.sh --target schema` | 14 days (`--retention-days 14`) |
| Daily 02:00 | `scripts/backup-mysqldump.sh --target server --retention-days 90` | 90 days, one copy per day |
| Hourly | copy `/var/lib/mysql-binlogs` off-host | 7 days, matching `binlog_expire_logs_seconds` |

Linux / WSL cron:

```cron
# m h dom mon dow  command
17 * * * *  cd /path/to/GrabMySeat && bash scripts/backup-mysqldump.sh --target schema >> backups/cron.log 2>&1
37 2 * * *  cd /path/to/GrabMySeat && bash scripts/backup-mysqldump.sh --target server --retention-days 90 >> backups/cron.log 2>&1
# binlog shipping: hourly copy of the log files to another disk or machine
7 * * * *  docker compose cp mysql:/var/lib/mysql-binlogs/. /mnt/backup-binlogs/
```

Deliberately off the hour (`17`, `37`) so the job does not collide with every
other cron job on the machine.

On Windows use **Task Scheduler** instead: trigger *At startup* and *Repeat every
1 hour*, action `wsl.exe --cd /mnt/c/projects/GrabMySeat bash scripts/backup-mysqldump.sh --target schema`.

Then, every day, actually **ship** them: `age -p | age -R <recipient> > dump.sql.gz.age`
(or `gpg -e`), and copy to a USB stick or a second machine. A backup that has
never left the laptop is not a backup.

### 5.4 RPO and RTO this design achieves

| Failure | RPO (data lost) | RTO (time to usable) |
| --- | --- | --- |
| Application bug, wrong `DELETE`, `DROP` by hand | **Seconds**, up to the moment before the mistake. Recovery replays the binlog to a timestamp just before it. | 5-15 min: newest dump + up to an hour of binlog replay |
| MySQL process crash or host power cut | **Nothing.** `sync_binlog=1` and `innodb_flush_log_at_trx_commit=1` mean a committed transaction is on disk. Restart and carry on; the event scheduler flag comes back with the compose command. | 1-2 min: `docker compose up -d mysql` |
| Lost Docker volume / reformatted disk | **Up to 1 hour** (the hourly dump cadence), and only if the dumps were copied off-host. Everything after the newest copied dump is recovered from its binlogs if the binlogs were copied too. | 30-60 min: re-pull image, restore dump, replay binlog, re-run migrations |
| Kafka down or data volume lost | No data loss in MySQL. Kafka is not in the booking path; only SSE seat updates and notifications pause. | n/a: restart Kafka; notifications resume from the `notifications` table |

These are local-laptop numbers. The honest limit is the **single named volume**:
it lives on one disk, so disk failure loses everything since the last off-host
copy. Off-host copies of both the dumps and the binlog directory are the only
mitigation, and they are a cron line, not a purchase.

---

## 6. PITR drill runbook

The drill is the demo. MySQL has no undo, so recovery always means
replay-forward: restore a base dump, then replay the binary logs up to a chosen
moment.

### 6.1 Prepare a mistake worth recovering from

```bash
docker compose up -d
docker compose exec mysql mysql -h127.0.0.1 -uroot -p

mysql> SELECT NOW();                       -- note the time, e.g. 10:42:07
mysql> DELETE FROM bookings WHERE booking_id = 7;   -- the "accident"
mysql> SELECT COUNT(*) FROM bookings;      -- wrong number
```

### 6.2 Run the drill to just before the accident

```bash
cd /path/to/GrabMySeat
export MYSQL_PWD='...'
bash scripts/pitr-restore.sh --target-time "2026-10-04 10:41:30" --yes
```

What the script does, in order:

1. Refuses to go on if `log_bin` is off, and prints the exact compose flags that
   fix it.
2. Confirms the server has binary logs, and that every binlog it lists is
   actually present in `backups/binlogs`. A missing file is a hole in the
   recovery window, and `--stop-datetime` would stop at the hole while the drill
   still claimed success, so it is refused. Copy the files out
   (`docker compose cp mysql:/var/lib/mysql-binlogs/. backups/binlogs`) or, if an
   incomplete recovery is genuinely acceptable, pass `--allow-binlog-gaps`.
3. Picks **one base dump per live schema** - the newest
   `gms-backup-*-<schema>-schema.sql.gz` for each - runs `gzip -t` on each, and
   refuses any dump containing `CREATE DATABASE`. There is no override for that:
   a `server`-flavour dump would rebuild the live schema, which is exactly the
   outcome the drill exists to prevent.
4. Derives the drill database name (`grabmyseat_restore_drill`,
   `gms_customer_restore_drill`, ...) and gates it three ways: plain
   identifier, must end in `restore_drill`, and must not be `grabmyseat`,
   `gms_customer`, `gms_admin`, `mysql`, `sys`, `performance_schema` or
   `information_schema`. **No live schema is ever written to.**
5. `DROP DATABASE IF EXISTS` + `CREATE DATABASE` each drill database, then loads
   each schema's own dump into its own drill database. One dump cannot seed two
   schemas: a schema-flavour dump holds a single schema, so loading it into the
   second drill database would leave that database without the tables the replay
   needs.
6. Replays the binlog files through
   `mysqlbinlog --start-datetime=... --stop-datetime="<target>" --database=<live schema>`
   (one `--database` per live schema), rewriting each `use <live>;` to
   `use <drill>;` with `sed`, and pipes it into `mysql --force`.
7. Reports, per drill database: table / routine / trigger / event counts, row
   counts for `users`, `movies`, `theatres`, `shows`, `show_seats`, `bookings`,
   `booking_seats`, `audit_log`, and the result of `CALL sp_check_integrity()`.
   **Zero rows from `sp_check_integrity()` means the recovered copy has no double
   bookings**, which is the project's own proof that the restore is sound. A
   non-zero result exits non-zero.

The replay window starts at the **oldest** base dump in the set, because
replaying an event onto a database that has no schema for it yet is a silent
data loss. Pass `--start-time` explicitly if you need something else.

The script exits non-zero on integrity failures and never drops the drill
database at the end, so you can inspect it:

```sql
SELECT * FROM bookings WHERE booking_id = 7;   -- the row is back
```

Clean up when you are done (this is the only destructive statement you should
type by hand):

```sql
DROP DATABASE grabmyseat_restore_drill;
```

### 6.3 Timezones, the one thing that silently breaks a drill

`mysqlbinlog --stop-datetime` is evaluated in the **client's** time zone, while
the events were written with the **server's**. The script passes
`--default-time-zone="$GMS_TZ"` (default `Asia/Kolkata`, matching
`docker-compose.yml`), which MySQL resolves itself.

`--start-time` and `--target-time` are typed in **this machine's** local zone,
and the window is compared in epoch seconds so both bounds can never be read in
different zones. If the machine's zone and the server's disagree, the script
warns you rather than silently landing hours away. Check with
`scripts/pitr-restore.sh --list-binlogs`, which prints `server time_zone`,
`log_bin`, `binlog_format` and the expiry window.

Note that `GMS_TZ` is used for `mysqlbinlog`, not for shell arithmetic: setting
`TZ=<zone> date ...` silently resolves to **UTC** on hosts with no time-zone
database (Git Bash on Windows is the common case), which is why the scripts
never do that.

### 6.4 Before the review

A backup that has never been restored is not a backup. Run at least one full
drill, and one on the actual demo machine, before the project review - and save
the output in `docs/`.

---

## 7. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `port is already allocated` on 3306 | A local MySQL, or a previous container | Stop it, or change the host side: `"127.0.0.1:3307:3306"` |
| `mysqld is alive` in logs but the app cannot connect | Wrong DSN host: containers use `mysql:3306`, the host uses `127.0.0.1:3306` | Match the client to where it runs |
| Seats stuck `LOCKED` forever | `event_scheduler` is off | `SET GLOBAL event_scheduler = ON;` now, and keep the flag in the compose command |
| `mysqld can't write to /var/lib/mysql-binlogs` | Fresh volume owned by root | `docker compose up volumes-init` then `docker compose up -d mysql` |
| `Access denied` for `root@...` in the backup script | Password not exported | `export MYSQL_PWD=...`, or `MYSQL_DEFAULTS_EXTRA_FILE` pointing at a `chmod 600` file |
| `mysqldump: Error: 'Access denied; you need (at least one of) the PROCESS privilege(s)' | A restricted backup user | Use `--no-tablespaces` (already set) or grant `PROCESS` |
| "dump does not mention sp_lock_seats" | Migrations not applied, or `--routines` missing | Run `db/migrations/`, dump with `--routines` |
| Drill stops with "no binary logs to replay" | `log_bin` off, or logs expired past 7 days | Recreate MySQL with the binlog flags; check the volume still exists |
| Drill refuses "binlogs ... are missing" | Files were never copied out of the container | `docker compose cp mysql:/var/lib/mysql-binlogs/. backups/binlogs` |
| Drill refuses "no base dump for schema 'X'" | No `--target schema` dump for that schema, or only a `--target server` one | `bash scripts/backup-mysqldump.sh --target schema` |
| Drill replays nothing | Window is empty, or the machine's zone differs from the server's | Run `--list-binlogs`; pass `--start-time` and `--target-time` explicitly. The script warns when the zones disagree |
| `$'\r': command not found` | CRLF line endings from Windows editors | `dos2unix scripts/*.sh` and add `*.sh text eol=lf` to `.gitattributes` |
| Backend cannot reach Kafka | Using `127.0.0.1` from inside the compose network | Use `kafka:9092` |

---

## 8. Schema naming note

The blueprint currently describes one schema (`grabmyseat`) with two MySQL
*identities* (`gms_customer` with `customer_role`, `gms_admin` with
`admin_role`), while a two-schema layout (`gms_customer`, `gms_admin`) is also
in use. Both scripts take a list rather than hardcoding either, so both layouts
work:

```bash
GMS_DATABASES="grabmyseat gms_customer gms_admin" bash scripts/backup-mysqldump.sh
```

A schema that does not exist on the server is reported and skipped; the run only
fails if nothing in the list exists. Set `GMS_DATABASES` to just the schemas your
checkout actually has, and the drill database names follow automatically.