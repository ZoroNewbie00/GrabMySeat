$env:DB_CUSTOMER_DSN = "gms_customer:gms_dev_customer_change_me@tcp(127.0.0.1:3306)/grabmyseat?parseTime=true&loc=Asia%2FKolkata"
$env:DB_ADMIN_DSN = "gms_admin:gms_dev_admin_change_me@tcp(127.0.0.1:3306)/grabmyseat?parseTime=true&loc=Asia%2FKolkata"
$env:JWT_PRIVATE_KEY_PATH = "c:\projects\GrabMySeat\keys\private.pem"
$env:JWT_PUBLIC_KEY_PATH = "c:\projects\GrabMySeat\keys\public.pem"
$env:APP_ENV = "dev"
$env:DEV_SQL_INSPECTOR = "true"
$env:JWT_COOKIE_SECURE = "false"
$env:DB_LOCK_WAIT_TIMEOUT_SECONDS = "15"
$env:HTTP_ADDR = ":8080"
$env:CORS_ORIGINS = "http://localhost:5173,http://localhost:3000"

Write-Host "Starting GrabMySeat API on :8080..."
.\api.exe
