import type { Plugin } from "@opencode-ai/plugin"
import {
  findDropViolations,
  isBackendGoPath,
  isMigrationSqlPath,
  normalizePath,
  SQL_EXT,
} from "./sqlGuard.js"

const STATICCHECK_COOLDOWN_MS = 15_000
const STATICCHECK_TIMEOUT_MS = 20_000
const GOFMT_TIMEOUT_MS = 10_000

const WRITE_TOOLS = new Set(["edit", "write", "patch", "multiedit", "apply_patch"])
const BLOCKED_KINDS = new Set(["DROP_TABLE", "DROP_SCHEMA_OBJECT", "TRUNCATE_TABLE"])

const lastStaticcheckRun = new Map<string, number>()

function resolvePath(args: Record<string, unknown>): string {
  const candidate =
    args.filePath ?? args.path ?? args.file ?? args.target ?? args.filepath ?? args.file_path
  if (typeof candidate === "string" && candidate.length > 0) return normalizePath(candidate)
  return ""
}

function absoluteOf(root: string, path: string): string {
  if (path.startsWith("/")) return path
  return `${root}/${path.replace(/^\.\//, "")}`
}

function proposedSql(args: Record<string, unknown>): string | null {
  if (typeof args.content === "string") return args.content
  if (typeof args.oldString === "string" && typeof args.newString === "string") {
    return `${args.oldString}\n${args.newString}`
  }
  return null
}

function blockMessage(path: string, violations: Array<{ kind: string; detail: string }>): string {
  const body = violations.map((v) => `  - ${v.kind}: ${v.detail}`).join("\n")
  return (
    `[gms-guardrails] blocked write to ${path}\n` +
    `${body}\n\n` +
    "db/migrations/ is the forward-only customer schema. DROP TABLE, TRUNCATE, " +
    "DROP DATABASE and DROP SCHEMA are refused because they destroy live booking " +
    "rows and cannot be replayed against an existing environment.\n" +
    "Use ALTER TABLE ... DROP COLUMN for retired columns so history is preserved.\n" +
    "If this is genuinely a teardown script, move it out of db/migrations/ (for " +
    "example db/teardown/) and retry."
  )
}

export const GmsGuardrails: Plugin = async ({ $, directory, worktree }) => {
  const root = normalizePath(directory ?? worktree ?? process.cwd())

  const auditMigrationDir = async (): Promise<string[]> => {
    try {
      const listing = await $`ls -1 ${`${root}/db/migrations`}`.quiet().text()
      const files = listing
        .split("\n")
        .map((f) => f.trim())
        .filter((f) => f && SQL_EXT.test(f))

      const offenders: string[] = []
      for (const file of files) {
        const body = await $`cat ${`${root}/db/migrations/${file}`}`.quiet().text()
        if (findDropViolations(body).some((v) => BLOCKED_KINDS.has(v.kind))) {
          offenders.push(file)
        }
      }
      return offenders
    } catch {
      return []
    }
  }

  return {
    "tool.execute.before": async (input, output) => {
      const tool = String(input.tool ?? "").toLowerCase()
      if (!WRITE_TOOLS.has(tool)) return

      const args = (output.args ?? {}) as Record<string, unknown>
      const path = resolvePath(args)
      if (!path) return

      if (isMigrationSqlPath(path)) {
        const proposed = proposedSql(args)
        let violations = proposed === null ? [] : findDropViolations(proposed)

        let onDisk = ""
        let diskReadable = true
        try {
          onDisk = await $`cat ${absoluteOf(root, path)}`.quiet().text()
        } catch {
          diskReadable = false
        }

        if (diskReadable) {
          const alreadyPresent = proposed !== null && onDisk.includes(proposed)
          violations = alreadyPresent ? [] : findDropViolations(onDisk)
        }

        const blocking = violations.filter((v) => BLOCKED_KINDS.has(v.kind))
        if (blocking.length > 0) throw new Error(blockMessage(path, blocking))
        return
      }

      if (isBackendGoPath(path)) {
        const offenders = await auditMigrationDir()
        if (offenders.length > 0) {
          throw new Error(
            "[gms-guardrails] backend Go edits paused: destructive SQL is present in " +
              `db/migrations/ (${offenders.join(", ")}).\n` +
              "Make those migrations reversible first, so sp_lock_seats() and booking " +
              "rows cannot be dropped out from under a running service.",
          )
        }
      }
    },

    "tool.execute.after": async (input, output) => {
      const tool = String(input.tool ?? "").toLowerCase()
      if (!WRITE_TOOLS.has(tool)) return

      const args = (output.args ?? {}) as Record<string, unknown>
      const path = resolvePath(args)
      if (!isBackendGoPath(path)) return

      const absolute = absoluteOf(root, path)

      try {
        await $`gofmt -w ${absolute}`.timeout(GOFMT_TIMEOUT_MS).quiet()
      } catch {
        return
      }

      const pkgDir = absolute.slice(0, absolute.lastIndexOf("/"))
      const now = Date.now()
      if (now - (lastStaticcheckRun.get(pkgDir) ?? 0) < STATICCHECK_COOLDOWN_MS) return
      lastStaticcheckRun.set(pkgDir, now)

      try {
        await $`staticcheck -checks=inherit,-ST1000,-ST1003,-ST1020,-ST1021,-ST1022 ${pkgDir}`.timeout(
          STATICCHECK_TIMEOUT_MS,
        )
      } catch {
        return
      }
    },
  }
}

export default GmsGuardrails
