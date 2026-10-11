#!/usr/bin/env bash
set -euo pipefail
echo "ALTER USER 'gms_customer'@'%' REQUIRE NONE; ALTER USER 'gms_admin'@'%' REQUIRE NONE; FLUSH PRIVILEGES;" | docker exec -i gms-mysql mysql -h 127.0.0.1 -P 3306 -uroot -pgms_dev_root_change_me
echo "SSL_REQUIREMENT_RELAXED_SUCCESSFULLY"
