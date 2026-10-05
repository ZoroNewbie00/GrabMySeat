#!/usr/bin/env bash
# =============================================================================
# scripts/backup-mysqldump.sh
#
# Logical backup of GrabMySeat. Safe to run repeatedly: every run writes new
# timestamped files and never touches an existing dump, so a cron job, a manual
# run and a drill can all overlap.
#
# Platform: POSIX-ish bash. NOT Windows batch. On Windows run it through WSL
# (`wsl bash scripts/backup-mysqldump.sh`) or Git Bash, with LF line endings
# (this file is written with LF; if Git reports CRLF, run
# `dos2unix scripts/backup-mysqldump.sh` or add a .gitattributes entry).
#
# Credentials: read from the environment, never from the command line and never
# echoed. Two supported ways, in order of preference:
#   1) export MYSQL_DEFAULTS_EXTRA_FILE=~/.my.cnf   (chmod 600; [client] section)
#   2) export MYSQL_PWD=...                         (inherited by the client; the
#      MySQL clients read it, so the secret never appears in `ps` or in argv)
# Do not run this with `bash -x`: tracing prints the environment.
#
# Usage
#   scripts/backup-mysqldump.sh [options]
#     --backup-dir DIR        where dumps land      (default backups/db)
#     --databases "a b c"     schemas to dump       (default: GMS_DATABASES)
#     --target server|schema  server = includes CREATE DATABASE / USE, so it is
#                              a whole-server restore; schema = no CREATE
#                              DATABASE, so it can be loaded into an empty
#                              database of your choosing. scripts/pitr-restore.sh
#                              needs the `schema` flavour, because a `server`
#                              dump would recreate live-named databases.
#     --retention-days N      delete dumps older than N days (0 = keep all)
#     --allow-remote          required if MYSQL_HOST is not loopback
#     --dry-run               report what would happen and exit
#     -h, --help
#
# Environment
#   MYSQL_HOST (127.0.0.1)  MYSQL_PORT (3306)  MYSQL_USER (root)
#   GMS_DATABASES  space-separated list of schemas to dump
#   BACKUP_DIR, RETENTION_DAYS, LOG_FILE, GMS_COMPRESS_LEVEL
#
# Exit codes: 0 ok, 1 error, 2 nothing to do / refused.
# =============================================================================

set -euo pipefail
set +x # belt and braces: never trace, this script reads secrets from the env

SCRIPT_NAME="$(basename "$0")"
SCRIPT_DIR="$(cd -- "$(dirname -- "$0")" && pwd)"
REPO_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"

# ---------------------------------------------------------------- defaults ---
MYSQL_HOST="${MYSQL_HOST:-127.0.0.1}"
MYSQL_PORT="${MYSQL_PORT:-3306}"
MYSQL_USER="${MYSQL_USER:-root}"
# The blueprint still describes a single `grabmyseat` schema, while the local
# stack also names two per-role schemas. Both are listed so the default run is
# correct either way; a schema that does not exist is reported and skipped, and
# the run only fails if NOTHING exists.
GMS_DATABASES="${GMS_DATABASES:-grabmyseat gms_customer gms_admin}"
BACKUP_DIR="${BACKUP_DIR:-$REPO_ROOT/backups/db}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
LOG_FILE="${LOG_FILE:-$BACKUP_DIR/backup.log}"
GMS_COMPRESS_LEVEL="${GMS_COMPRESS_LEVEL:-6}"

TARGET="server"
ALLOW_REMOTE=0
DRY_RUN=0
DUMPED_COUNT=0

# This is the ONLY glob the retention sweep may touch. Keep it in sync with the
# filename built below.
DUMP_GLOB='gms-backup-*.sql.gz'

# ------------------------------------------------------------------ output ---
ts() { date -u +'%Y-%m-%dT%H:%M:%SZ'; }

# Single funnel for all output so the log directory always exists before the
# first line is appended, including on an early failure.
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

usage() {
  awk 'NR <= 2 { next } /^# ={20,}/ { exit } { sub(/^#[[:space:]]?/, ""); print }' "$0"
}

# ------------------------------------------------------------------- flags ---
while [ "$#" -gt 0 ]; do
  case "$1" in
    --backup-dir)
      BACKUP_DIR="${2:?--backup-dir needs a value}"
      LOG_FILE="$BACKUP_DIR/backup.log"
      shift 2
      ;;
    --databases)
      GMS_DATABASES="${2:?--databases needs a value}"
      shift 2
      ;;
    --target)
      TARGET="${2:?--target needs server or schema}"
      shift 2
      ;;
    --retention-days)
      RETENTION_DAYS="${2:?--retention-days needs a value}"
      shift 2
      ;;
    --allow-remote)
      ALLOW_REMOTE=1
      shift
      ;;
    --dry-run)
      DRY_RUN=1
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

case "$TARGET" in
  server | schema) ;;
  *) die "--target must be 'server' or 'schema', got '$TARGET'" ;;
esac

case "$RETENTION_DAYS" in
  '' | *[!0-9]*) die "--retention-days must be a whole number, got '$RETENTION_DAYS'" ;;
esac

# Refuse to dump a remote host by accident. A backup job that silently points at
# the wrong server is worse than no job at all. Checked before any client tool
# is touched so the refusal is immediate and cheap.
case "$MYSQL_HOST" in
  localhost | 127.* | ::1 | '[::1]') ;;
  *)
    if [ "$ALLOW_REMOTE" -ne 1 ]; then
      printf '%s ERROR refusing to back up non-local host %s; pass --allow-remote if that is really what you want\n' "$(ts)" "$MYSQL_HOST" >&2
      exit 2
    fi
    warn "backing up remote host $MYSQL_HOST (--allow-remote was given)"
    ;;
esac

# ------------------------------------------------------------- preflight ----
command -v mysqldump >/dev/null 2>&1 || die "mysqldump not found on PATH (MySQL client tools)"
command -v mysqladmin >/dev/null 2>&1 || die "mysqladmin not found on PATH (MySQL client tools)"
command -v gzip >/dev/null 2>&1 || die "gzip not found on PATH"
command -v zgrep >/dev/null 2>&1 || die "zgrep not found on PATH (part of gzip)"

MYSQLDUMP_BIN="mysqldump"
MYSQLADMIN_BIN="mysqladmin"

# `--defaults-extra-file` must be the FIRST argument of the client.
DEFAULTS_ARGS=()
if [ -n "${MYSQL_DEFAULTS_EXTRA_FILE:-}" ]; then
  [ -r "$MYSQL_DEFAULTS_EXTRA_FILE" ] || die "MYSQL_DEFAULTS_EXTRA_FILE is not readable: $MYSQL_DEFAULTS_EXTRA_FILE"
  perms="$(ls -l "$MYSQL_DEFAULTS_EXTRA_FILE" | cut -c1-10)"
  case "$perms" in
    -rw-------) ;;
    *) warn "$MYSQL_DEFAULTS_EXTRA_FILE is readable by others ($perms); chmod 600 it" ;;
  esac
  DEFAULTS_ARGS=(--defaults-extra-file="$MYSQL_DEFAULTS_EXTRA_FILE")
fi

if ! "$MYSQLADMIN_BIN" "${DEFAULTS_ARGS[@]+"${DEFAULTS_ARGS[@]}"}" \
  --host="$MYSQL_HOST" --port="$MYSQL_PORT" --user="$MYSQL_USER" --protocol=TCP ping >/dev/null 2>&1; then
  die "cannot reach MySQL at $MYSQL_HOST:$MYSQL_PORT as '$MYSQL_USER' (check the password: MYSQL_PWD or MYSQL_DEFAULTS_EXTRA_FILE)"
fi

mkdir -p -- "$BACKUP_DIR"
BACKUP_DIR="$(cd -- "$BACKUP_DIR" && pwd)"

# --------------------------------------------------------- dump flags -------
# --single-transaction  consistent InnoDB snapshot without locking tables, so
#                       the demo stays usable while the backup runs. It cannot
#                       make DDL consistent: do not run migrations mid-backup.
# --routines            CRITICAL. sp_lock_seats, sp_confirm_booking,
#                       sp_cancel_booking, sp_release_expired_locks,
#                       sp_check_integrity, fn_calculate_price, fn_refund_amount.
#                       Without this the restore produces a database that
#                       cannot lock a single seat.
# --events              CRITICAL. ev_release_expired_locks, the every-minute job
#                       that frees 10-minute seat locks. SET GLOBAL
#                       event_scheduler = ON is not part of a dump either, so
#                       keep the flag in docker-compose.yml.
# --triggers            trg_max_10_seats, trg_booking_audit, trg_seat_status_guard,
#                       trg_review_requires_booking, append-only audit triggers.
# --set-gtid-purged=OFF GTIDs are not replicated or restored here; without this
#                       mysqldump tries to write gtid_purged and fails on a
#                       server that has no GTID history.
# --hex-blob            binary columns (poster caches, audit detail JSON) stay
#                       byte-exact instead of being escaped and mangled.
# --no-tablespaces      without PROCESS the dump would otherwise abort on
#                       INFORMATION_SCHEMA.INNODB_TABLESPACES.
DUMP_FLAGS=(
  --single-transaction
  --quick
  --routines
  --triggers
  --events
  --set-gtid-purged=OFF
  --hex-blob
  --no-tablespaces
  --default-character-set=utf8mb4
)

# `server` dumps carry CREATE DATABASE + USE, so they are a whole-server
# restore. `schema` dumps omit both, which is what makes them safe to load into
# a database of our choosing (scripts/pitr-restore.sh relies on this). The
# argument list is built per schema inside the loop below.

STAMP="$(date -u +'%Y%m%dT%H%M%SZ')"

log "=== $SCRIPT_NAME starting (host=$MYSQL_HOST port=$MYSQL_PORT user=$MYSQL_USER target=$TARGET stamp=$STAMP) ==="

TMP_FILES=()
cleanup() {
  local f
  for f in "${TMP_FILES[@]+"${TMP_FILES[@]}"}"; do
    if [ -e "$f" ]; then rm -f -- "$f"; fi
  done
}
trap cleanup EXIT

# Warn (do not fail) when the SQL objects this project depends on are missing:
# an empty database is a legitimate first run, a silently procedure-less
# restore is not.
verify_sql_objects() {
  local file="$1" db="$2" obj
  for obj in sp_lock_seats sp_release_expired_locks sp_check_integrity ev_release_expired_locks; do
    if ! zgrep -q "$obj" "$file"; then
      warn "$db: dump does not mention $obj - have the migrations been applied?"
    fi
  done
}

# Verify a dump we just wrote: non-empty, gzip stream intact, and (cheaply) that
# it really contains DDL. A truncated gzip is the classic silent backup failure.
verify_dump() {
  local file="$1" size
  [ -f "$file" ] || die "expected dump is missing: $file"
  size="$(wc -c <"$file" | tr -d ' ')"
  [ "$size" -gt 0 ] || die "dump is empty (0 bytes): $file"
  [ "$size" -gt 512 ] || warn "dump is suspiciously small ($size bytes): $file"
  if ! gzip -t -- "$file" 2>/dev/null; then
    die "gzip integrity check failed (corrupt or truncated dump): $file"
  fi
  if ! zgrep -q -m1 -E 'CREATE (TABLE|DATABASE)' "$file"; then
    warn "no CREATE TABLE/CREATE DATABASE found in $file - is the schema empty?"
  fi
  log "verified $file (${size} bytes, gzip -t ok)"
}

# ---------------------------------------------------------------- backup ----
for db in $GMS_DATABASES; do
  # Validate the identifier before it is ever interpolated into a command.
  case "$db" in
    *[!a-zA-Z0-9_]* | '') die "refusing to dump invalid schema name: '$db'" ;;
  esac

  exists="$("$MYSQLADMIN_BIN" "${DEFAULTS_ARGS[@]+"${DEFAULTS_ARGS[@]}"}" \
    --host="$MYSQL_HOST" --port="$MYSQL_PORT" --user="$MYSQL_USER" --protocol=TCP \
    --batch --skip-column-names \
    --execute="SELECT SCHEMA_NAME FROM INFORMATION_SCHEMA.SCHEMATA WHERE SCHEMA_NAME = '$db'" 2>/dev/null || true)"
  if [ "$exists" != "$db" ]; then
    warn "schema '$db' does not exist on $MYSQL_HOST - skipping"
    continue
  fi

  final="$BACKUP_DIR/gms-backup-$STAMP-$db-$TARGET.sql.gz"
  # Leading dot: the retention glob (gms-backup-*.sql.gz) can never match a
  # half-written temporary file, so an interrupted run leaves no debris that a
  # later sweep could mistake for a valid dump.
  tmp="$BACKUP_DIR/.gms-tmp-$STAMP-$db.sql.gz"
  TMP_FILES+=("$tmp")

  if [ -e "$final" ]; then
    die "refusing to overwrite an existing dump: $final"
  fi

  if [ "$DRY_RUN" -eq 1 ]; then
    log "dry-run: would dump $db -> $final"
    continue
  fi

  if [ "$TARGET" = "server" ]; then
    DATABASE_ARGS=(--databases) # emits CREATE DATABASE + USE for this schema
  else
    DATABASE_ARGS=() # schema only: safe to load into any database
  fi

  log "dumping $db ..."
  # pipefail makes a mysqldump failure fail the whole pipeline, so a truncated
  # stream can never be renamed into place as if it were a good backup.
  if ! "$MYSQLDUMP_BIN" "${DEFAULTS_ARGS[@]+"${DEFAULTS_ARGS[@]}"}" \
    --host="$MYSQL_HOST" --port="$MYSQL_PORT" --user="$MYSQL_USER" --protocol=TCP \
    "${DUMP_FLAGS[@]}" ${DATABASE_ARGS[@]+"${DATABASE_ARGS[@]}"} "$db" |
    gzip "-$GMS_COMPRESS_LEVEL" >"$tmp"; then
    die "mysqldump failed for $db (nothing was kept)"
  fi
  mv -f -- "$tmp" "$final"

  verify_dump "$final"
  verify_sql_objects "$final" "$db"
  DUMPED_COUNT=$((DUMPED_COUNT + 1))
  log "wrote $final"
done

if [ "$DRY_RUN" -eq 1 ]; then
  log "dry-run complete, nothing written"
  exit 0
fi

if [ "$DUMPED_COUNT" -eq 0 ]; then
  die "no schema in '$GMS_DATABASES' exists on $MYSQL_HOST - nothing was backed up (set GMS_DATABASES)"
fi

# ------------------------------------------------------------- retention ----
# Only files matching this script's own naming pattern are eligible, and only
# in its own backup directory at depth 1. Anything a human dropped in there
# (a restored copy, a README, a partial download) is left alone.
if [ "$RETENTION_DAYS" -gt 0 ]; then
  swept=0
  while IFS= read -r old; do
    [ -n "$old" ] || continue
    swept=$((swept + 1))
    log "retention: removing $old"
    rm -f -- "$old"
  done < <(find "$BACKUP_DIR" -maxdepth 1 -type f -name "$DUMP_GLOB" -mtime "+$RETENTION_DAYS" -print)
  log "retention: $swept file(s) older than $RETENTION_DAYS day(s) removed"
else
  log "retention: disabled (RETENTION_DAYS=0)"
fi

kept="$(find "$BACKUP_DIR" -maxdepth 1 -type f -name "$DUMP_GLOB" | wc -l | tr -d ' ')"
log "=== $SCRIPT_NAME done: $DUMPED_COUNT dump(s) written this run, $kept kept in $BACKUP_DIR ==="
log "restore with: gzip -dc <file>.sql.gz | mysql -h $MYSQL_HOST -P $MYSQL_PORT -u $MYSQL_USER <target-db>"