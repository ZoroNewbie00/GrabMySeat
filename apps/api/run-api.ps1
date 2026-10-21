# PowerShell launcher for GrabMySeat API
Set-Location $PSScriptRoot

$env:APP_ENV = "dev"
$env:HTTP_ADDR = ":8080"
$env:DB_CUSTOMER_DSN = "gms_customer:gms_dev_customer_change_me@tcp(127.0.0.1:3306)/grabmyseat?parseTime=true&loc=Asia%2FKolkata&tls=skip-verify&innodb_lock_wait_timeout=15"
$env:DB_ADMIN_DSN = "gms_admin:gms_dev_admin_change_me@tcp(127.0.0.1:3306)/grabmyseat?parseTime=true&loc=Asia%2FKolkata&tls=skip-verify&innodb_lock_wait_timeout=15"
$env:DB_LOCK_WAIT_TIMEOUT_SECONDS = "15"
$env:JWT_PRIVATE_KEY_PATH = "$PSScriptRoot/../../keys/private.pem"
$env:JWT_PUBLIC_KEY_PATH = "$PSScriptRoot/../../keys/public.pem"
$env:DEV_SQL_INSPECTOR = "true"
$env:CORS_ORIGINS = "http://localhost:3000,http://localhost:3001,http://localhost:3002,http://localhost:5173,http://localhost:5174,http://localhost:6196"

Write-Host "Starting GrabMySeat Go API on :8080..." -ForegroundColor Cyan
go run ./cmd/api
