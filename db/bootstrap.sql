-- db/bootstrap.sql  | run ONCE as root, BEFORE the migrations. Secrets are substituted from the environment, never committed:
--   envsubst < db/bootstrap.sql | mysql -uroot -p        (needs GMS_MIGRATOR_PASSWORD)
CREATE DATABASE IF NOT EXISTS grabmyseat CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- Two host entries for one identity: 'localhost' covers a socket connection (docker compose exec,
-- verify.sh's default), '127.0.0.1' covers TCP (apply.sh's default, verify.sh with MYSQL_CONN=-h127.0.0.1).
-- MySQL treats them as distinct accounts, so a TCP migrator login fails with 1045 unless both exist.
CREATE USER IF NOT EXISTS 'gms_migrator'@'localhost'  IDENTIFIED BY '${GMS_MIGRATOR_PASSWORD}';
CREATE USER IF NOT EXISTS 'gms_migrator'@'127.0.0.1' IDENTIFIED BY '${GMS_MIGRATOR_PASSWORD}';

-- Schema owner + definer of every routine/trigger/event. No GRANT OPTION, no SUPER, no FILE.
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES, CREATE VIEW, SHOW VIEW,
      TRIGGER, CREATE ROUTINE, ALTER ROUTINE, EXECUTE, EVENT, CREATE TEMPORARY TABLES
   ON grabmyseat.* TO 'gms_migrator'@'localhost', 'gms_migrator'@'127.0.0.1';
