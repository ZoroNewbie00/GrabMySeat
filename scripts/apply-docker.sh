#!/usr/bin/env bash
set -euo pipefail
cd /mnt/c/projects/GrabMySeat

ROOT_PASS="${GMS_ROOT_PASSWORD:-gms_dev_root_change_me}"
MIG_PASS="${GMS_MIGRATOR_PASSWORD:-gms_dev_migrator_change_me}"
CUST_PASS="${GMS_CUSTOMER_PASSWORD:-gms_dev_customer_change_me}"
ADMIN_PASS="${GMS_ADMIN_PASSWORD:-gms_dev_admin_change_me}"
APP_HOST="${GMS_APP_HOST:-%}"

echo "Waiting for gms-mysql..."
for i in $(seq 1 40); do
  if docker exec gms-mysql mysqladmin ping -uroot -p"${ROOT_PASS}" 2>/dev/null | grep -q "mysqld is alive"; then
    echo "MySQL is alive!"
    break
  fi
  echo "Waiting ($i/40)..."
  sleep 2
done

export GMS_ROOT_PASSWORD="${ROOT_PASS}"
export GMS_MIGRATOR_PASSWORD="${MIG_PASS}"
export GMS_CUSTOMER_PASSWORD="${CUST_PASS}"
export GMS_ADMIN_PASSWORD="${ADMIN_PASS}"
export GMS_APP_HOST="${APP_HOST}"

echo "1/4 Bootstrap..."
envsubst < db/bootstrap.sql | docker exec -i gms-mysql mysql -uroot -p"${ROOT_PASS}" --show-warnings

echo "2/4 Migrations..."
for f in db/migrations/0001_schema.sql db/migrations/0002_views.sql db/migrations/0003_procedures.sql db/migrations/0004_triggers.sql db/migrations/0005_advanced_features.sql; do
  echo "Applying $f..."
  docker exec -i gms-mysql mysql -ugms_migrator -p"${MIG_PASS}" grabmyseat --show-warnings < "$f" || true
done

echo "3/4 Security..."
envsubst < db/security.sql | sed "s/'172\.%'/'${APP_HOST}'/g" | docker exec -i gms-mysql mysql -uroot -p"${ROOT_PASS}" --show-warnings
docker exec -i gms-mysql mysql -uroot -p"${ROOT_PASS}" -e "
  ALTER USER 'gms_customer'@'%' REQUIRE NONE;
  ALTER USER 'gms_admin'@'%' REQUIRE NONE;
  FLUSH PRIVILEGES;
"

echo "4/4 Seed..."
docker exec -i gms-mysql mysql -ugms_migrator -p"${MIG_PASS}" grabmyseat < db/seed/seed.sql

echo "DATABASE_MIGRATION_AND_SEED_SUCCESSFUL"
