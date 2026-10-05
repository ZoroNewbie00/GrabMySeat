# GrabMySeat OpenCode Guardrails

Project-level OpenCode plugin enforcing two repo invariants. Loaded
automatically — no config entry needed, because OpenCode auto-discovers any
`*.ts` / `*.js` file in `.opencode/plugin/`.

Restart OpenCode after editing either file; config is not hot-reloaded.

| File | Role |
|---|---|
| `gms-guardrails.ts` | Plugin entry, registers both hooks |
| `sqlGuard.js` | Pure SQL scanner, no OpenCode dependencies |
| `sqlGuard.test.mjs` | 29 assertions, `node sqlGuard.test.mjs` |

---

## Why this is an OpenCode plugin and not `hook.json`

The repo's `documentation/templates/HOOKS_FACTORY_PROMPT.md` and
`generated-skills/hook-factory/SKILL.md` generate **Claude Code** hooks:
`hook.json` merged into `.claude/settings.json` under seven Claude-specific
events (`PostToolUse`, `PreToolUse`, `SubagentStop`, …).

OpenCode has no such mechanism. Its equivalent is the `Plugin`/`Hooks` API —
a function returning `{ "tool.execute.before", "tool.execute.after", ... }`.
The two systems are not interchangeable.

The hook-factory safety rules were carried over regardless:

| hook-factory rule | How it applies here |
|---|---|
| Tool detection | Bun shell fails silently if `gofmt` / `staticcheck` is absent |
| Silent failure | `tool.execute.after` wraps everything in try/catch and returns |
| Bounded runtime | `gofmt` 10s timeout, `staticcheck` 20s timeout |
| Fast post-write hook | staticcheck is throttled to one run per package per 15s |
| Path traversal safety | paths are normalised and matched against anchored patterns |
| No destructive operations | this plugin's entire purpose is to block them |

---

## Rule 1 — Go formatting and lint on backend edits

`tool.execute.after`, on any write under `backend/` ending in `.go`:

1. `gofmt -w <file>`
2. `staticcheck` on the file's package, throttled to once per 15s per package

Style-only checks (`ST1000` package comment, `ST1003` naming) are disabled
because this is a teaching project and those produce noise, not defects.

Never blocks. Linting is advisory; if `staticcheck` is missing or slow, the
edit still lands.

### Installing staticcheck

It is **not** on `PATH` in this environment. Until it is installed, step 2 is a
silent no-op:

```bash
go install honnef.co/go/tools/cmd/staticcheck@latest
```

The binary lands in `%USERPROFILE%\go\bin` on Windows, `~/go/bin` elsewhere.
That directory must be on `PATH` for the hook to find it.

---

## Rule 2 — destructive SQL refused in `db/migrations/`

`tool.execute.before`, on any write to a `*.sql` / `*.ddl` file under a
`db/migrations/` path segment.

Blocked: `DROP TABLE`, `DROP TEMPORARY TABLE`, `TRUNCATE`, `DROP DATABASE`,
`DROP SCHEMA`.

The write is rejected by throwing, which aborts the tool call.

### Avoiding false positives

Naive `grep DROP TABLE` blocks legitimate migrations. The scanner in
`sqlGuard.js` strips SQL before matching:

- `-- line comments`, `# hash comments`, `/* block comments */`
- `'single'`, `"double"`, and `` `backtick` `` quoted strings, including
  `''` escapes and backslash escapes

So `INSERT INTO audit(msg) VALUES ('DROP TABLE seat')` and
`-- DROP TABLE seat` both pass. `ALTER TABLE ... DROP COLUMN` is explicitly
allowed, which is the correct reversible alternative.

### Why it matters for GrabMySeat

`sp_lock_seats()` and the booking rows are the core of the concurrency
demonstration. A teardown script committed under `db/migrations/` replays
against every existing environment and destroys live booking state. The correct
path is `ALTER TABLE ... DROP COLUMN`.

If a teardown script is genuinely required, move it to `db/teardown/` and the
guard stops applying.

### Path matching is fail-closed

`MIGRATION_DIR` matches any path containing a `db/migrations/` segment, so
`backend/db/migrations/x.sql` is also guarded. A guard against data loss should
err toward blocking.

### Cross-check

Editing a Go file under `backend/` triggers a read-only audit of every `.sql`
in `db/migrations/`. If destructive SQL is found, the Go edit is blocked until
it is fixed, so schema teardown cannot slip in alongside a code change.

---

## Scope

Both hooks fire only for write tools: `edit`, `write`, `patch`, `multiedit`,
`apply_patch`. Reads, greps, and shell commands are untouched.

## Tests

```bash
node .opencode/plugin/sqlGuard.test.mjs
```

29 assertions covering case variants, backticks, multi-line statements, comment
and string stripping, escaped quotes, `DROP INDEX` vs `DROP TABLE`, and path
normalisation for both Windows and POSIX separators.