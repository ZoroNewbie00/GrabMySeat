# CLAUDE.md

Guidance for the OpenCode configuration of GrabMySeat: the guardrail plugin, the viva-examiner
agent, and the database slash commands.

**This directory targets OpenCode, not Claude Code.** The two have different extension
mechanisms and the difference matters:

| | Claude Code | OpenCode |
|---|---|---|
| Hooks | `hook.json` + `.claude/settings.json` | `.opencode/plugin/*.ts`, auto-discovered |
| Hook events | named events (`PreToolUse`) | `tool.execute.before` / `tool.execute.after` |
| Agents | `.claude/agents/*.md` | `.opencode/agent/*.md` |
| Commands | `.claude/commands/*.md` | `.opencode/command/*.md` |

Do not paste Claude-Code `hook.json` here. It will be silently ignored.

## Layout

| Path | Purpose |
|------|---------|
| `plugin/gms-guardrails.ts` | Plugin entry point (format + lint + migration guard) |
| `plugin/sqlGuard.js` | Pure SQL destructive-command scanner |
| `plugin/sqlGuard.test.mjs` | 29 assertions over the scanner |
| `plugin/README.md` | Behaviour, rationale, install notes |
| `agent/dbms-viva-examiner.md` | Read-only DBMS viva examiner |
| `command/demo-reset.md` | Loopback-gated schema rebuild |
| `command/test-deadlock.md` | Provoke and observe MySQL 1213 |
| `command/verify-integrity.md` | `sp_check_integrity()` + independent re-derivation |

## Plugin: gms-guardrails

Runs `gofmt -w` then throttled `staticcheck` (15s per package) after any `.go` write under
`backend/`, and scans `*.sql` writes for destructive statements before they land.

Two design decisions worth preserving:

1. **The SQL scanner parses, it does not regex.** Comments and quoted strings are stripped
   first, so `-- DROP TABLE t;` and `SELECT 'DROP TABLE'` are correctly allowed while a real
   `DROP TABLE` is blocked. A substring match would flag both the false positives and the
   evasion.
2. **Path matching is fail-closed.** A path is treated as a migration if *any* segment is
   `db/migrations`, so `backend/db/migrations/` is caught as well as `db/migrations/`.

`staticcheck` is **not installed by default**. That half of the hook fails silently. Install
it (`go install honnef.co/go/tools/cmd/staticcheck@latest`) or the lint coverage is a fiction —
`gofmt` still runs.

`sqlGuard.js` has no default export and is a pure module, not a plugin. Keep helper modules out
of the auto-discovery path if that ever changes.

## Frontmatter Rules

The agent and commands were validated against OpenCode's parser. Allowed keys only:

- **Agent** — `name`, `model`, `variant`, `description`, `mode`, `hidden`, `color`, `steps`,
  `options`, `permission`, `disable`, `temperature`, `top_p`
- **Command** — `description`, `agent`, `model`, `variant`, `subtask`

Unknown keys are silently folded into `options` rather than rejected, so a typo fails quietly.

**There is no `prompt:` key.** The markdown body *is* the prompt. A `prompt:` frontmatter key
is not a thing, and `template:` is not either.

## Agent: dbms-viva-examiner

`mode: subagent`, read-only (`edit`/`write`/`patch` denied). It is an **examiner, not a tutor**:
it asks, waits for a committed answer, and grades against a rubric. It must not reveal answers
up front, and must push back when a student asserts a guarantee the isolation level does not
actually provide.

Its question bank deliberately includes trap questions about the record-lock vs gap-lock
distinction. Do not "soften" those into vague questions — they are the pedagogically valuable
part.

## Commands

- **`/demo-reset <schema>`** — requires an explicit argument and refuses non-loopback hosts.
  Replays migrations in filename order, then *proves* `event_scheduler = ON`. Teardown SQL goes
  in `db/teardown/`, outside the guardrail's matched path.
- **`/test-deadlock`** — builds a concurrency harness that provokes a real MySQL 1213 and
  reports success/failure counts and lock hold times. Phase 1 first establishes the
  non-deadlocking baseline, so a failure is distinguishable from a bad harness.
- **`/verify-integrity`** — read-only. Calls `sp_check_integrity()` *and* independently
  re-derives the checks, so a bug in the routine itself cannot hide a real violation. Exits
  non-zero on any violation.

## Verification

```bash
node .opencode/plugin/sqlGuard.test.mjs   # 29 assertions
```

For every `.md` here: confirm the frontmatter parses as YAML, contains only allowed keys, and
that the body below the `---` is non-empty.

---

**Companion**: [../db/CLAUDE.md](../db/CLAUDE.md), [../backend/CLAUDE.md](../backend/CLAUDE.md)
