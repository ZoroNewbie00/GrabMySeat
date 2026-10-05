import { findDropViolations, isMigrationSqlPath, isBackendGoPath } from "./sqlGuard.js"

const cases = [
  ["plain insert", "INSERT INTO seat(seat_id) VALUES ('A1');", false],
  ["drop table plain", "DROP TABLE seat;", true],
  ["drop table if exists", "DROP TABLE IF EXISTS seat;", true],
  ["drop temporary table", "DROP TEMPORARY TABLE tmp_x;", true],
  ["drop table lowercase", "drop   table   seat ;", true],
  ["drop table backticked", "DROP TABLE `seat`;", true],
  ["line comment hides drop", "-- DROP TABLE seat;\nINSERT INTO seat VALUES (1);", false],
  ["block comment hides drop", "/* DROP TABLE seat; */\nINSERT INTO seat VALUES (1);", false],
  ["string literal hides drop", "INSERT INTO audit(msg) VALUES ('DROP TABLE seat');", false],
  ["hash comment hides drop", "# DROP TABLE seat\nINSERT INTO seat VALUES (1);", false],
  ["truncate table", "TRUNCATE TABLE seat;", true],
  ["truncate bare", "TRUNCATE seat;", true],
  ["drop database", "DROP DATABASE gms;", true],
  ["drop schema", "DROP SCHEMA gms;", true],
  ["alter drop column allowed", "ALTER TABLE seat DROP COLUMN legacy_flag;", false],
  ["drop index allowed", "DROP INDEX idx_seat_show ON seat;", false],
  ["drop index explicit table", "DROP INDEX idx ON seat;", false],
  ["multiline drop", "DROP\n  TABLE\n  seat;", true],
  ["drop column in create", "CREATE TABLE t (a INT);\n-- nothing\n", false],
  ["escaped quote hides drop", "INSERT INTO a VALUES ('it''s DROP TABLE');", false],
]

let pass = 0
let fail = 0

for (const [name, sql, shouldBlock] of cases) {
  const violations = findDropViolations(sql)
  const blocked = violations.some((v) =>
    ["DROP_TABLE", "DROP_SCHEMA_OBJECT", "TRUNCATE_TABLE"].includes(v.kind),
  )
  const ok = blocked === shouldBlock
  if (ok) pass += 1
  else fail += 1
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${name.padEnd(28)} expected=${shouldBlock ? "BLOCK" : "allow"} got=${
      blocked ? "BLOCK" : "allow"
    } ${ok ? "" : JSON.stringify(violations)}`,
  )
}

const pathCases = [
  ["db/migrations/001_init.sql", true, false],
  ["db\\migrations\\002_seed.sql", true, false],
  ["./db/migrations/003_x.sql", true, false],
  ["backend/internal/handler/lock.go", false, true],
  ["backend/main.go", false, true],
  ["backend/db/migrations/x.sql", true, false],
  ["frontend/src/App.jsx", false, false],
  ["db/seeds/seed.sql", false, false],
  ["db/migrationsx/a.sql", false, false],
]

for (const [p, wantMigration, wantGo] of pathCases) {
  const m = isMigrationSqlPath(p)
  const g = isBackendGoPath(p)
  const ok = m === wantMigration && g === wantGo
  if (ok) pass += 1
  else fail += 1
  console.log(
    `${ok ? "PASS" : "FAIL"}  path ${p.padEnd(38)} migration=${m} backendGo=${g}`,
  )
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
