#!/usr/bin/env bash
# Bash launcher for GrabMySeat API (Git Bash or WSL)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

export APP_ENV=dev
export HTTP_ADDR=:8080
export DB_CUSTOMER_DSN="gms_customer:gms_dev_customer_change_me@tcp(127.0.0.1:3306)/grabmyseat?parseTime=true&loc=Asia%2FKolkata&tls=skip-verify&innodb_lock_wait_timeout=15"
export DB_ADMIN_DSN="gms_admin:gms_dev_admin_change_me@tcp(127.0.0.1:3306)/grabmyseat?parseTime=true&loc=Asia%2FKolkata&tls=skip-verify&innodb_lock_wait_timeout=15"
export DB_LOCK_WAIT_TIMEOUT_SECONDS=15
export JWT_PRIVATE_KEY_PATH="$SCRIPT_DIR/../../keys/private.pem"
export JWT_PUBLIC_KEY_PATH="$SCRIPT_DIR/../../keys/public.pem"
export DEV_SQL_INSPECTOR=true
export CORS_ORIGINS="http://localhost:3000,http://localhost:3001,http://localhost:3002,http://localhost:5173,http://localhost:5174,http://localhost:6196"

echo "Starting GrabMySeat Go API on :8080..."
go run ./cmd/api
