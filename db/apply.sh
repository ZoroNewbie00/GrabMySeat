#!/bin/bash
# db/apply.sh | applies the whole database layer, in order, to an EMPTY MySQL 8.0 instance.
#   GMS_ROOT_PASSWORD=.. GMS_MIGRATOR_PASSWORD=.. GMS_CUSTOMER_PASSWORD=.. GMS_ADMIN_PASSWORD=.. db/apply.sh [--seed]
# Docker:  docker compose exec -T mysql ... or set MYSQL_CONN="-h127.0.0.1 -P3306" to reach a published port.
# GMS_APP_HOST = host pattern the two app accounts may connect from (default 172.% = the compose network).
set -euo pipefail
cd "$(dirname "$0")/.."
CONN=${MYSQL_CONN:--h127.0.0.1}
root() { mysql -uroot ${GMS_ROOT_PASSWORD:+-p"$GMS_ROOT_PASSWORD"} $CONN --show-warnings "$@"; }
mig()  { mysql -ugms_migrator -p"$GMS_MIGRATOR_PASSWORD" $CONN --show-warnings "$@"; }

echo "1/4 bootstrap (root): database + gms_migrator";  envsubst < db/bootstrap.sql | root
echo "2/4 migrations (gms_migrator)"
for f in db/migrations/0001_schema.sql db/migrations/0002_views.sql db/migrations/0003_procedures.sql db/migrations/0004_triggers.sql db/migrations/0005_advanced_features.sql db/migrations/0006_fix_lock_seat_id_namespace.sql; do
  echo "    $f"; mig < "$f"
done
echo "3/4 security (root): roles, grants, app accounts"
envsubst < db/security.sql | sed "s/'172\.%'/'${GMS_APP_HOST:-172.%}'/g" | root
if [ "${1:-}" = "--seed" ]; then echo "4/4 seed (gms_migrator): demo data + 7 days of shows"; mig < db/seed/seed.sql >/dev/null; fi
echo "done. Verify with: bash db/tests/verify.sh"
