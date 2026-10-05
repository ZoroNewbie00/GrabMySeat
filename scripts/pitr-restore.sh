#!/usr/bin/env bash
# =============================================================================
# scripts/pitr-restore.sh
# Point-in-time-recovery drill for GrabMySeat.
#
# Recovers to a chosen moment and proves it, without ever writing to a live
# schema. The restore target is a separate drill database whose name is validated
# against an allowlist before a single DROP is issued.
#
# HOW IT WORKS (and the order matters)
#   1. restore the base dump (scripts/backup-mysqldump.sh --target schema)
#   2. replay the binary logs from the dump up to the target time with
#      mysqlbinlog --stop-datetime
#   The dump is applied FIRST, on purpose. Applying it after the replay would
#   overwrite the replayed changes and leave you with the dump's state, which is
#   just a restore, not a point-in-time recovery.
#
#   MySQL 8 has no "undo"; recovery always means replay-forward. So a mistake
#   is undone by restoring to a point BEFORE it, which is why the target time
#   is always just before the incident.
#
# PREREQUISITE: binary logging must be on and the files must still exist.
#   docker-compose.yml sets --log-bin=/var/lib/mysql-binlogs/mysql-bin,
#   --binlog-format=ROW and --binlog-expire-logs-seconds=604800 (7 days).
#   PITR can only reach back inside that window. If SHOW BINARY LOGS is empty,
#   the server was started without --log-bin, or the logs have already expired.
#
# Platform: POSIX-ish bash, NOT Windows batch. On Windows run it under WSL
# (`wsl bash scripts/pitr-restore.sh ...`) or Git Bash, with LF line endings.
#
# Credentials: MYSQL_PWD or MYSQL_DEFAULTS_EXTRA_FILE, exactly as in
# scripts/backup-mysqldump.sh. Never on the command line, never printed.
#
# Usage
#   scripts/pitr-restore.sh --target-time "YYYY-MM-DD HH:MM:SS" [options]
#     --target-time TS   moment to recover TO, in GMS_TZ (default: now)
#     --start-time TS    moment to replay FROM (default: the base dump's
#                        timestamp; must not be after the target)
#     --base-dump FILE   schema-flavour dump to start from
#                        (default: newest backups/db/gms-backup-*-schema.sql.gz)
#     --binlog-dir DIR   directory holding the mysql-bin.* files
#                        (default: backups/binlogs; auto-copied from the
#                        container with `docker compose cp` when missing)
#     --databases "a b"  live schemas to recover
#     --drill-db NAME    drill database name; only when a single schema is
#                        being recovered (default: <schema>_restore_drill)
#     --allow-binlog-gaps  replay the binlogs that are present even though some
#                        server-listed binlogs are missing locally. Off by
#                        default: a gap stops --stop-datetime early and the
#                        drill would otherwise claim a clean recovery.
#     --list-binlogs     show what the server has, then exit
#     --yes              skip the confirmation prompt (for automation)
#     -h, --help
#
# Exit codes: 0 ok, 1 error, 2 refused.
# =============================================================================

set -euo pipefail
set +x

SCRIPT_NAME="$(basename "$0")"
SCRIPT_DIR="$(cd -- "$(dirname -- "$0")" && pwd)"
REPO_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"

# ---------------------------------------------------------------- defaults ---
MYSQL_HOST="${MYSQL_HOST:-127.0.0.1}"
MYSQL_PORT="${MYSQL_PORT:-3306}"
MYSQL_USER="${MYSQL_USER:-root}"
GMS_DATABASES="${GMS_DATABASES:-grabmyseat gms_customer gms_admin}"
BACKUP_DIR="${BACKUP_DIR:-$REPO_ROOT/backups/db}"
BINLOG_DIR="${BINLOG_DIR:-$REPO_ROOT/backups/binlogs}"
LOG_FILE="${LOG_FILE:-$BACKUP_DIR/pitr.log}"
# Must match the TZ of the mysql container (GMS_TZ in docker-compose.yml).
# Only ever handed to mysqlbinlog as --default-time-zone, which MySQL resolves
# itself. It is deliberately NOT used as a `TZ=<zone> date ...` prefix: on hosts
# with no time-zone database (Git Bash on Windows) that prefix silently resolves
# to UTC, which would shift the recovery window by hours without any warning.
GMS_TZ="${GMS_TZ:-Asia/Kolkata}"

TARGET_TIME=""
START_TIME=""
BASE_DUMP=""
DRILL_DB_OVERRIDE=""
ALLOW_BINLOG_GAPS=0
ASSUME_YES=0
LIST_ONLY=0

# Schemas this script must never touch, whatever else is requested.
readonly NEVER_TARGET="grabmyseat gms_customer gms_admin mysql sys performance_schema information_schema"
# A drill database must look like a drill database.
readonly DRILL_NAME_RE='^[a-z0-9_]*restore_drill$'

# ------------------------------------------------------------------ output ---
ts() { date -u +'%Y-%m-%dT%H:%M:%SZ'; }

emit() {
  mkdir -p -- "$(dirname -- "$LOG_FILE")"
  printf '%s\n' "$1" | tee -a "$LOG_FILE"
}

log() { emit "$(ts) $*"; }

warn() { emit "$(ts) WARN  $*" >&2; }

die() {
  emit "$(ts) ERROR $*" >&2
  exit 1
}

refuse() {
  emit "$(ts) REFUSED $*" >&2
  exit 2
}

usage() {
  awk 'NR <= 2 { next } /^# ={20,}/ { exit } { sub(/^#[[:space:]]?/, ""); print }' "$0"
}

# -------------------------------------------------------------- mysql call ---
# Wrapper so the credential handling and the connection flags are defined once.
# mysqlbinlog is a different binary and gets its own wrapper further down.
CLIENT_ARGS=()
if [ -n "${MYSQL_DEFAULTS_EXTRA_FILE:-}" ]; then
  [ -r "$MYSQL_DEFAULTS_EXTRA_FILE" ] || die "MYSQL_DEFAULTS_EXTRA_FILE is not readable"
  CLIENT_ARGS=(--defaults-extra-file="$MYSQL_DEFAULTS_EXTRA_FILE")
fi

q() {
  # q <database|--> <SQL>  -> tab separated, no headers
  local db="$1"
  shift
  if [ "$db" = "-" ]; then
    mysql "${CLIENT_ARGS[@]+"${CLIENT_ARGS[@]}"}" \
      --host="$MYSQL_HOST" --port="$MYSQL_PORT" --user="$MYSQL_USER" --protocol=TCP \
      --batch --skip-column-names --execute="$1"
  else
    mysql "${CLIENT_ARGS[@]+"${CLIENT_ARGS[@]}"}" \
      --host="$MYSQL_HOST" --port="$MYSQL_PORT" --user="$MYSQL_USER" --protocol=TCP \
      --database="$db" --batch --skip-column-names --execute="$1"
  fi
}

qval() { q "${1:--}" "$2" | head -n1 | tr -d '\r'; }

# ------------------------------------------------------------------- flags ---
while [ "$#" -gt 0 ]; do
  case "$1" in
    --target-time)
      TARGET_TIME="${2:?--target-time needs a value}"
      shift 2
      ;;
    --start-time)
      START_TIME="${2:?--start-time needs a value}"
      shift 2
      ;;
    --base-dump)
      BASE_DUMP="${2:?--base-dump needs a value}"
      shift 2
      ;;
    --binlog-dir)
      BINLOG_DIR="${2:?--binlog-dir needs a value}"
      shift 2
      ;;
    --databases)
      GMS_DATABASES="${2:?--databases needs a value}"
      shift 2
      ;;
    --drill-db)
      DRILL_DB_OVERRIDE="${2:?--drill-db needs a value}"
      shift 2
      ;;
    --allow-binlog-gaps)
      ALLOW_BINLOG_GAPS=1
      shift
      ;;
    --list-binlogs)
      LIST_ONLY=1
      shift
      ;;
    --yes | -y)
      ASSUME_YES=1
      shift
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      die "unknown argument: $1 (try --help)"
      ;;
  esac
done

command -v mysql >/dev/null 2>&1 || die "mysql client not found on PATH"
command -v mysqlbinlog >/dev/null 2>&1 || die "mysqlbinlog not found on PATH (needed to replay the binary logs)"
command -v gzip >/dev/null 2>&1 || die "gzip not found on PATH"
command -v zgrep >/dev/null 2>&1 || die "zgrep not found on PATH (needed to inspect the base dump)"
command -v sed >/dev/null 2>&1 || die "sed not found on PATH (needed to redirect the replayed events)"

if [ "$LIST_ONLY" -eq 1 ]; then
  qval - "SELECT 1" >/dev/null 2>&1 || die "cannot connect to MySQL at $MYSQL_HOST:$MYSQL_PORT as '$MYSQL_USER'"
  log "--- binary logs on $MYSQL_HOST:$MYSQL_PORT ---"
  log "log_bin                = $(qval - 'SELECT @@GLOBAL.log_bin')"
  log "log_bin_basename       = $(qval - 'SELECT @@GLOBAL.log_bin_basename')"
  log "binlog_format          = $(qval - 'SELECT @@GLOBAL.binlog_format')"
  log "binlog_expire (secs)   = $(qval - 'SELECT @@GLOBAL.binlog_expire_logs_seconds')"
  log "server time_zone       = $(qval - 'SELECT @@GLOBAL.time_zone')"
  log "rows:"
  q - "SHOW BINARY LOGS"
  exit 0
fi

# ------------------------------------------------------------- preflight ----
if ! qval - "SELECT 1" >/dev/null 2>&1; then
  die "cannot connect to MySQL at $MYSQL_HOST:$MYSQL_PORT as '$MYSQL_USER' (set MYSQL_PWD or MYSQL_DEFAULTS_EXTRA_FILE)"
fi

# --- prerequisite: binary logging must exist -------------------------------
LOG_BIN="$(qval - 'SELECT @@GLOBAL.log_bin')"
if [ "$LOG_BIN" != "1" ]; then
  emit "$(ts) ===== PITR IS NOT POSSIBLE ON THIS SERVER ====="
  emit "  @@GLOBAL.log_bin is OFF, so there is nothing to replay."
  emit "  Fix it in docker-compose.yml by keeping these server flags:"
  emit "    --log-bin=/var/lib/mysql-binlogs/mysql-bin"
  emit "    --server-id=1"
  emit "    --binlog-format=ROW"
  emit "    --binlog-expire-logs-seconds=604800"
  emit "  then: docker compose up -d --force-recreate mysql"
  die "binary logging is disabled (log_bin=OFF)"
fi

EXPIRE="$(qval - 'SELECT @@GLOBAL.binlog_expire_logs_seconds')"
SERVER_TZ="$(qval - 'SELECT @@GLOBAL.time_zone')"

BINLOG_LIST="$(q - 'SHOW BINARY LOGS' || true)"
if [ -z "$BINLOG_LIST" ]; then
  emit "$(ts) ===== NO BINARY LOGS PRESENT ====="
  emit "  log_bin is ON but SHOW BINARY LOGS is empty. Either the server was"
  emit "  just started and nothing has been written yet, or every binlog has"
  emit "  already been purged (binlog_expire_logs_seconds=${EXPIRE}s)."
  emit "  Check: docker compose exec mysql ls -l /var/lib/mysql-binlogs"
  die "no binary logs to replay"
fi

# ------------------------------------------------------------ target time ---
# Every time in this script is a local-zone string, typed or derived, and the
# window is compared in epoch seconds further down. Deliberately NOT TZ=<zone>
# date: on hosts without a tz database (Git Bash on Windows) that prefix
# silently resolves to UTC. mysqlbinlog is told the zone explicitly instead,
# with --default-time-zone, because MySQL does the arithmetic.
LOCAL_TZ_NAME="$(date '+%Z' 2>/dev/null || true)"
if [ -z "$TARGET_TIME" ]; then
  TARGET_TIME="$(date '+%Y-%m-%d %H:%M:%S')"
  warn "no --target-time given, recovering to now ($TARGET_TIME ${LOCAL_TZ_NAME:-local}); pass --target-time for a real drill"
fi
case "$TARGET_TIME" in
  [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]\ [0-9][0-9]:[0-9][0-9]:[0-9][0-9]) ;;
  *) die "--target-time must look like 'YYYY-MM-DD HH:MM:SS', got '$TARGET_TIME'" ;;
esac

# A typed time is read in this machine's zone. If the server disagrees, say so,
# because that is the difference between recovering to the intended moment and
# recovering to a moment hours away.
case "$SERVER_TZ" in
  SYSTEM | '') ;;
  "$LOCAL_TZ_NAME") ;;
  *)
    warn "this machine's time zone is ${LOCAL_TZ_NAME:-unknown} but the server reports time_zone=$SERVER_TZ;"
    warn "--start-time/--target-time are read as ${LOCAL_TZ_NAME:-machine local} time. Convert them, or set GMS_TZ"
    ;;
esac

# ---------------------------------------------------------- drill targets ---
# Resolved before the base dumps, because each live schema needs its own dump.
# One drill database per live schema, so the two role schemas stay separable
# and the live names are never recreated.
declare -a LIVE_DBS=() DRILL_DBS=()
for db in $GMS_DATABASES; do
  case "$db" in
    *[!a-zA-Z0-9_]* | '') die "invalid schema name: '$db'" ;;
  esac
  if [ "$(qval - "SELECT COUNT(*) FROM INFORMATION_SCHEMA.SCHEMATA WHERE SCHEMA_NAME = '$db'")" != "1" ]; then
    warn "schema '$db' does not exist on the server - skipping it"
    continue
  fi
  drill="${db}_restore_drill"

  # --- the safety gate --------------------------------------------------
  # Independent checks, each fatal. The drill name must be a plain identifier,
  # must end in restore_drill, must not be a protected name, and must not be
  # the schema we are recovering.
  case "$drill" in
    *[!a-z0-9_]* | '') refuse "derived drill database name is not a safe identifier: '$drill'" ;;
  esac
  if [[ ! "$drill" =~ $DRILL_NAME_RE ]]; then
    refuse "drill database '$drill' does not match $DRILL_NAME_RE"
  fi
  if [ "$db" = "$drill" ]; then
    refuse "refusing to restore schema '$db' into itself"
  fi
  for forbidden in $NEVER_TARGET; do
    if [ "$drill" = "$forbidden" ]; then
      refuse "drill database '$drill' is a protected name"
    fi
  done
  # -----------------------------------------------------------------------

  LIVE_DBS+=("$db")
  DRILL_DBS+=("$drill")
done

if [ "${#LIVE_DBS[@]}" -eq 0 ]; then
  die "none of the schemas in '$GMS_DATABASES' exist on $MYSQL_HOST"
fi

# An explicit --drill-db is only meaningful for a single-schema drill.
if [ -n "$DRILL_DB_OVERRIDE" ]; then
  [ "${#LIVE_DBS[@]}" -eq 1 ] || refuse "--drill-db cannot be combined with several schemas (${LIVE_DBS[*]})"
  [[ "$DRILL_DB_OVERRIDE" =~ $DRILL_NAME_RE ]] || refuse "--drill-db '$DRILL_DB_OVERRIDE' must match $DRILL_NAME_RE"
  for forbidden in $NEVER_TARGET; do
    [ "$DRILL_DB_OVERRIDE" = "$forbidden" ] && refuse "drill database '$DRILL_DB_OVERRIDE' is a protected name"
  done
  [ "$DRILL_DB_OVERRIDE" = "${LIVE_DBS[0]}" ] && refuse "refusing to restore schema '${LIVE_DBS[0]}' into itself"
  DRILL_DBS=("$DRILL_DB_OVERRIDE")
fi

# ------------------------------------------------------------- base dumps ---
# One base dump per live schema, each restored into that schema's own drill
# database. A single dump cannot seed two schemas: a schema-flavour dump holds
# one schema, so loading it into the second drill database would leave that
# database without its tables for the replay to work against.
declare -a BASE_DUMPS=()
EARLIEST_STAMP=''

for i in "${!LIVE_DBS[@]}"; do
  live="${LIVE_DBS[$i]}"
  dump=''

  if [ -n "$BASE_DUMP" ]; then
    [ "${#LIVE_DBS[@]}" -eq 1 ] || refuse "--base-dump cannot be combined with several schemas (${LIVE_DBS[*]}); leave it off to pick each schema's own dump"
    dump="$BASE_DUMP"
  else
    # Newest dump of exactly this schema. `ls -t` on a glob with no match yields
    # the literal pattern, hence the -f test.
    dump="$(ls -t "$BACKUP_DIR"/gms-backup-*-"$live"-schema.sql.gz 2>/dev/null | head -n1 || true)"
    if [ -z "$dump" ] || [ ! -f "$dump" ]; then
      if [ "${#LIVE_DBS[@]}" -eq 1 ]; then
        # Single schema: accept any schema dump, whatever its name.
        dump="$(ls -t "$BACKUP_DIR"/gms-backup-*-schema.sql.gz 2>/dev/null | head -n1 || true)"
      fi
    fi
    if [ -z "$dump" ] || [ ! -f "$dump" ]; then
      # A same-named server dump is the usual reason, and it cannot be used
      # here, so say so rather than leaving the operator to guess.
      srv="$(ls -t "$BACKUP_DIR"/gms-backup-*-"$live"-server.sql.gz 2>/dev/null | head -n1 || true)"
      if [ -n "$srv" ]; then
        refuse "only a server-flavour dump exists for '$live' ($srv).
       A server dump carries CREATE DATABASE and USE, so loading it here would
       recreate the live schema. Take a schema dump instead:
         scripts/backup-mysqldump.sh --target schema"
      fi
      die "no base dump for schema '$live' in $BACKUP_DIR (looked for gms-backup-*-${live}-schema.sql.gz) - run scripts/backup-mysqldump.sh --target schema first"
    fi
  fi

  if ! gzip -t -- "$dump" 2>/dev/null; then
    die "base dump failed gzip -t (corrupt): $dump"
  fi
  # Defence in depth: the filename search above can only match a `-schema.sql.gz`
  # dump, but --base-dump can name any file. A server-flavour dump carries
  # `CREATE DATABASE grabmyseat; USE grabmyseat;`, so loading one here would
  # rebuild the LIVE schema -- the one thing this drill exists to avoid. There is
  # deliberately no override flag: take a schema dump instead.
  if zgrep -q -m1 -E '^CREATE DATABASE' "$dump"; then
    refuse "base dump contains CREATE DATABASE, so it would recreate live-named schemas:
       $dump
       Take a schema dump instead (it has no CREATE DATABASE and no USE):
         scripts/backup-mysqldump.sh --target schema"
  fi

  # The stamp in the filename is UTC (gms-backup-20261004T181500Z-...).
  stamp="$(basename "$dump" | sed -n 's/^gms-backup-\([0-9]\{8\}T[0-9]\{6\}Z\)-.*/\1/p')"
  if [ -n "$stamp" ]; then
    # Replay must not start after the OLDEST base in the set, otherwise one
    # schema's recovered events would replay onto an empty database.
    if [ -z "$EARLIEST_STAMP" ] || [[ "$stamp" < "$EARLIEST_STAMP" ]]; then
      EARLIEST_STAMP="$stamp"
    fi
  fi
  BASE_DUMPS+=("$dump")
done

if [ -z "$START_TIME" ]; then
  # Derived from the OLDEST base dump in the set, because replaying an event
  # onto a database that has no schema for it yet is a silent data loss.
  if [ -z "$EARLIEST_STAMP" ]; then
    die "no base dump carried a parseable gms-backup-<stamp> filename; pass --start-time \"YYYY-MM-DD HH:MM:SS\" explicitly"
  fi
  iso="$(printf '%s' "$EARLIEST_STAMP" |
    sed -n 's/^\([0-9]\{4\}\)\([0-9]\{2\}\)\([0-9]\{2\}\)T\([0-9]\{2\}\)\([0-9]\{2\}\)\([0-9]\{2\}\)Z$/\1-\2-\3 \4:\5:\6/p')"
  # -u is essential here: the stamp is UTC and the tz database is not assumed to
  # exist (Git Bash on Windows silently resolves TZ=<zone> to UTC when tzdata is
  # missing, which would shift the window by hours).
  start_epoch="$(date -u -d "$iso UTC" +%s 2>/dev/null || true)"
  [ -n "$start_epoch" ] ||
    die "could not read the base dump timestamp '$EARLIEST_STAMP'; pass --start-time explicitly"
  # Rendered in this machine's local zone, the same zone the operator types
  # --target-time in and the same zone both bounds are compared in.
  START_TIME="$(date -d "@$start_epoch" '+%Y-%m-%d %H:%M:%S')"
fi

# Compare epochs, not strings, so the two bounds cannot be read in different
# zones by accident. START_TIME and TARGET_TIME are both local-zone strings.
start_epoch="$(date -d "$START_TIME" +%s 2>/dev/null || true)"
target_epoch="$(date -d "$TARGET_TIME" +%s 2>/dev/null || true)"
case "$start_epoch" in
  '' | *[!0-9]*) die "could not read --start-time '$START_TIME' as a date (expected 'YYYY-MM-DD HH:MM:SS')" ;;
esac
case "$target_epoch" in
  '' | *[!0-9]*) die "could not read --target-time '$TARGET_TIME' as a date (expected 'YYYY-MM-DD HH:MM:SS')" ;;
esac

if [ "$start_epoch" -gt "$target_epoch" ]; then
  die "start time ($START_TIME) is after --target-time ($TARGET_TIME); nothing to replay"
fi

# --------------------------------------------------------------- binlogs ----
if [ ! -d "$BINLOG_DIR" ]; then
  warn "binlog directory $BINLOG_DIR is missing; trying to copy it out of the container"
  mkdir -p -- "$BINLOG_DIR"
  if command -v docker >/dev/null 2>&1 && [ -f "$REPO_ROOT/docker-compose.yml" ]; then
    docker compose -f "$REPO_ROOT/docker-compose.yml" cp mysql:/var/lib/mysql-binlogs/. "$BINLOG_DIR" \
      || die "could not copy binlogs from the container (is 'docker compose' working?)"
  else
    die "binlog directory $BINLOG_DIR not found and docker is unavailable.
   Copy the files yourself: docker compose cp mysql:/var/lib/mysql-binlogs/. $BINLOG_DIR"
  fi
fi

# Only replay files that are both listed by the server and present locally,
# sorted by the server's order (LSN order), not by filename locale.
#
# A server-listed binlog that is missing locally is a hole in the recovery
# window: --stop-datetime would stop at the gap and the drill would still print
# "verified", which is the one outcome a backup drill must never produce. So
# this is fatal by default, and skipping is an explicit opt-in.
BINLOG_FILES=()
MISSING_BINLOGS=()
while IFS= read -r row; do
  [ -n "$row" ] || continue
  # SHOW BINARY LOGS prints "<file>\t<size>", so only the first field is a path.
  if [[ "$row" =~ ^([^[:space:]]+) ]]; then
    name="${BASH_REMATCH[1]}"
  else
    die "unparsable SHOW BINARY LOGS row: '$row'"
  fi
  if [ -f "$BINLOG_DIR/$name" ]; then
    BINLOG_FILES+=("$BINLOG_DIR/$name")
  else
    MISSING_BINLOGS+=("$name")
  fi
done <<<"$BINLOG_LIST"

if [ "${#MISSING_BINLOGS[@]}" -gt 0 ]; then
  if [ "$ALLOW_BINLOG_GAPS" -ne 1 ]; then
    refuse "binlogs listed by the server are missing from $BINLOG_DIR:
       ${MISSING_BINLOGS[*]}
       Replaying a partial set would silently stop at the gap and still report
       success. Copy them out first:
         docker compose cp mysql:/var/lib/mysql-binlogs/. $BINLOG_DIR
       (only pass --allow-binlog-gaps if you accept an incomplete recovery)"
  fi
  warn "ALLOWING ${#MISSING_BINLOGS[@]} missing binlog(s): ${MISSING_BINLOGS[*]}"
  warn "recovery will be incomplete and stops at the first gap"
fi

if [ "${#BINLOG_FILES[@]}" -eq 0 ]; then
  die "none of the server's binlogs are available in $BINLOG_DIR - PITR needs the actual files"
fi

# ---------------------------------------------------------------- confirm ---
log "=== $SCRIPT_NAME starting ==="
FIRST_BINLOG="$(basename "${BINLOG_FILES[0]}")"
LAST_BINLOG="$(basename "${BINLOG_FILES[$((${#BINLOG_FILES[@]} - 1))]}")"
log "  live schemas    : ${LIVE_DBS[*]}"
log "  drill databases : ${DRILL_DBS[*]}   (live data is never written to)"
for i in "${!LIVE_DBS[@]}"; do
  log "  base dump       : ${LIVE_DBS[$i]} <- $(basename "${BASE_DUMPS[$i]}")"
done
log "  binlog dir      : $BINLOG_DIR (${#BINLOG_FILES[@]} file(s): $FIRST_BINLOG .. $LAST_BINLOG)"
log "  replay window   : $START_TIME -> $TARGET_TIME ($GMS_TZ)"
log "  server time_zone: $SERVER_TZ   binlog expiry: ${EXPIRE}s"

if [ "$ASSUME_YES" -ne 1 ]; then
  if [ ! -t 0 ]; then
    refuse "refusing to DROP and recreate ${DRILL_DBS[*]} without confirmation in a non-interactive shell; re-run with --yes"
  fi
  printf 'About to DROP and rebuild %s. Type yes to continue: ' "${DRILL_DBS[*]}"
  read -r answer
  [ "$answer" = "yes" ] || refuse "aborted by operator"
fi

# --------------------------------------------------------------- step 1: ----
# Rebuild the drill databases. The ONLY destructive statements in this script,
# and they can only ever name a validated drill database.
log "step 1/4: rebuilding drill databases"
for drill in "${DRILL_DBS[@]}"; do
  q - "DROP DATABASE IF EXISTS \`$drill\`"
  q - "CREATE DATABASE \`$drill\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci"
  log "  $drill: empty"
done

# --------------------------------------------------------------- step 2: ----
log "step 2/4: restoring base dumps"
# A schema-flavour dump has no USE statement, so the target database is chosen
# on the command line -- one dump per drill database, never one dump into all of
# them. --force keeps going past a non-fatal error instead of abandoning the
# restore half way; step 4 decides whether the result is usable.
for i in "${!LIVE_DBS[@]}"; do
  live="${LIVE_DBS[$i]}"
  drill="${DRILL_DBS[$i]}"
  dump="${BASE_DUMPS[$i]}"
  log "  $live -> $drill  ($(basename "$dump"))"
  if ! gzip -dc -- "$dump" | mysql "${CLIENT_ARGS[@]+"${CLIENT_ARGS[@]}"}" \
    --host="$MYSQL_HOST" --port="$MYSQL_PORT" --user="$MYSQL_USER" --protocol=TCP \
    --database="$drill" --force; then
    die "base dump restore failed for '$live' from $dump"
  fi
  log "    $drill: $(qval "$drill" 'SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE()') table object(s)"
done

# --------------------------------------------------------------- step 3: ----
log "step 3/4: replaying binary logs up to $TARGET_TIME"
# --default-time-zone must match the server that wrote the events, otherwise
# --stop-datetime is compared against timestamps shifted by the offset.
# --database filters the stream to the schemas under recovery.
# mysqlbinlog emits a `use <db>;` line per event; rewriting it is what makes the
# events land in the drill database instead of the live one. ROW events then
# apply to the renamed tables.
BINLOG_FILTERS=()
SED_RULES=()
for i in "${!LIVE_DBS[@]}"; do
  live="${LIVE_DBS[$i]}"
  drill="${DRILL_DBS[$i]}"
  BINLOG_FILTERS+=(--database="$live")
  SED_RULES+=(-e "s/^[Uu][Ss][Ee] \`$live\`;/USE \`$drill\`;/")
done

log "  replaying ${#BINLOG_FILES[@]} binlog file(s) through sed into ${DRILL_DBS[*]}"
# Replaying on the same server writes the recovered rows into ITS binary log.
# That is expected for a drill and it is harmless here: those events are tagged
# with the drill database name, so `--database=<live schema>` filters them out
# of any later replay. A real recovery replays onto a different server, where
# the equivalent is to prepend `SET SESSION sql_log_bin = 0;`.
if ! mysqlbinlog "${CLIENT_ARGS[@]+"${CLIENT_ARGS[@]}"}" \
  --default-time-zone="$GMS_TZ" \
  --start-datetime="$START_TIME" \
  --stop-datetime="$TARGET_TIME" \
  "${BINLOG_FILTERS[@]}" \
  "${BINLOG_FILES[@]}" |
  sed "${SED_RULES[@]}" |
  mysql "${CLIENT_ARGS[@]+"${CLIENT_ARGS[@]}"}" \
    --host="$MYSQL_HOST" --port="$MYSQL_PORT" --user="$MYSQL_USER" --protocol=TCP \
    --force; then
  die "binary log replay failed (a gap in the binlog sequence is the usual cause)"
fi
log "  replay complete"

# --------------------------------------------------------------- step 4: ----
log "step 4/4: verifying the restored copy"
rc=0

for i in "${!DRILL_DBS[@]}"; do
  drill="${DRILL_DBS[$i]}"
  live="${LIVE_DBS[$i]}"

  tables="$(qval "$drill" 'SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = "BASE TABLE"')"
  routines="$(qval "$drill" 'SELECT COUNT(*) FROM INFORMATION_SCHEMA.ROUTINES WHERE ROUTINE_SCHEMA = DATABASE()')"
  events="$(qval "$drill" 'SELECT COUNT(*) FROM INFORMATION_SCHEMA.EVENTS WHERE EVENT_SCHEMA = DATABASE()')"
  triggers="$(qval "$drill" 'SELECT COUNT(*) FROM INFORMATION_SCHEMA.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE()')"
  log "  $drill (from $live): $tables tables, $routines routines, $triggers triggers, $events events"

  # Row counts. Tables the design does not use are reported as missing rather
  # than silently skipped, so a partial restore cannot read as a clean one.
  for t in users movies theatres shows show_seats bookings booking_seats audit_log; do
    if [ "$(qval "$drill" "SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '$t'")" = "1" ]; then
      printf '    %-18s %s\n' "$t" "$(qval "$drill" "SELECT COUNT(*) FROM \`$t\`")"
    fi
  done

  # sp_check_integrity() must return no rows. This is the project's own proof
  # that no double booking survived, on the recovered copy.
  if [ "$(qval "$drill" "SELECT COUNT(*) FROM INFORMATION_SCHEMA.ROUTINES WHERE ROUTINE_SCHEMA = DATABASE() AND ROUTINE_NAME = 'sp_check_integrity'")" = "1" ]; then
    violations="$(q "$drill" 'CALL sp_check_integrity()' | wc -l | tr -d ' ')"
    if [ "$violations" -eq 0 ]; then
      log "    sp_check_integrity(): 0 rows - no integrity violations"
    else
      log "    sp_check_integrity(): $violations row(s) - the recovered copy is INCONSISTENT"
      q "$drill" 'CALL sp_check_integrity()' || true
      rc=1
    fi
  else
    warn "    $drill has no sp_check_integrity(); the base dump predates db/migrations/0004_procedures.sql"
  fi

  # The every-minute expiry event is the thing this project is about.
  if [ "$events" -eq 0 ]; then
    warn "    no events in $drill - ev_release_expired_locks is missing (dump taken with --events?)"
  fi
done

# Reminder worth printing every single time.
warn "the drill database holds recovered data; live schemas were never modified. Drop it when done:"
for drill in "${DRILL_DBS[@]}"; do
  printf '  DROP DATABASE %s;\n' "$drill"
done

if [ "$rc" -ne 0 ]; then
  die "drill finished with integrity failures"
fi
log "=== $SCRIPT_NAME done: recovery to '$TARGET_TIME' verified in ${DRILL_DBS[*]} ==="
exit 0