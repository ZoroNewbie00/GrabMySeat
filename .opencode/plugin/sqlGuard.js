export const MIGRATION_DIR = /(^|[\\/])db[\\/]migrations[\\/]/
export const SQL_EXT = /\.(sql|ddl)$/i
export const GO_EXT = /\.go$/i
export const GO_DIR = /(^|[\\/])backend[\\/]/

export function normalizePath(input) {
  return String(input ?? "").replace(/\\/g, "/")
}

export function stripSqlCommentsAndStrings(sql) {
  let out = ""
  let i = 0
  let quote = null

  while (i < sql.length) {
    const ch = sql[i]
    const next = sql[i + 1]

    if (quote) {
      if (ch === "\\" && quote === "'") {
        i += 2
        continue
      }
      if (ch === quote) {
        if (next === quote) {
          i += 2
          continue
        }
        quote = null
      }
      i += 1
      continue
    }

    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch
      i += 1
      continue
    }

    if (ch === "-" && next === "-") {
      while (i < sql.length && sql[i] !== "\n") i += 1
      continue
    }

    if (ch === "#") {
      while (i < sql.length && sql[i] !== "\n") i += 1
      continue
    }

    if (ch === "/" && next === "*") {
      i += 2
      while (i < sql.length && !(sql[i] === "*" && sql[i + 1] === "/")) i += 1
      i += 2
      continue
    }

    out += ch
    i += 1
  }

  return out
}

export function findDropViolations(sql) {
  const code = stripSqlCommentsAndStrings(sql)
  const violations = []

  const truncateMatch = /\btruncate\s+(?:table\s+)?([`"']?[A-Za-z_$][\w$.]*[`"']?)/i.exec(code)
  const dropTable = /drop\s+(?:temporary\s+)?table/i.test(code)
  const dropNamespace = /drop\s+(?:database|schema)\b/i.test(code)

  if (!dropTable && !dropNamespace && !truncateMatch) return violations

  const statements = code
    .split(/;\s*(?:\n|$)|\n\s*\n/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean)

  for (const statement of statements) {
    if (/drop\s+(?:temporary\s+)?table/i.test(statement)) {
      violations.push({ kind: "DROP_TABLE", detail: statement.slice(0, 160) })
    }
  }

  if (truncateMatch) {
    violations.push({ kind: "TRUNCATE_TABLE", detail: `TRUNCATE applied to ${truncateMatch[1]}` })
  }

  for (const statement of statements) {
    if (/drop\s+(?:database|schema)\b/i.test(statement)) {
      violations.push({ kind: "DROP_SCHEMA_OBJECT", detail: statement.slice(0, 160) })
    }
  }

  if (dropTable && violations.length === 0) {
    violations.push({
      kind: "DROP_TABLE",
      detail: "destructive statement present but not isolable to a single statement",
    })
  }

  if (dropNamespace && violations.length === 0) {
    violations.push({
      kind: "DROP_SCHEMA_OBJECT",
      detail: "destructive statement present but not isolable to a single statement",
    })
  }

  const seen = new Set()
  return violations.filter((v) => {
    const key = `${v.kind}|${v.detail}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function isMigrationSqlPath(path) {
  const normalized = normalizePath(path)
  return MIGRATION_DIR.test(normalized) && SQL_EXT.test(normalized)
}

export function isBackendGoPath(path) {
  const normalized = normalizePath(path)
  return GO_DIR.test(normalized) && GO_EXT.test(normalized)
}
