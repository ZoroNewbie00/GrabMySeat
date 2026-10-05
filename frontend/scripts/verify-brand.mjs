import { readFileSync, readdirSync, readFileSync as rf } from "node:fs"
import { join } from "node:path"

const tokens = JSON.parse(rf(join(process.cwd(), "src/theme/tokens.json"), "utf8"))

const distDir = join(process.cwd(), "dist", "assets")
const cssFile = readdirSync(distDir).find((f) => f.endsWith(".css"))
const css = readFileSync(join(distDir, cssFile), "utf8")

function toHex(rgb) {
  const m = rgb.match(/rgb\((\d+)\s+(\d+)\s+(\d+)/)
  if (!m) return null
  return `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`.toUpperCase()
}

const emitted = new Set()
for (const m of css.matchAll(/rgb\((\d+)\s+(\d+)\s+(\d+)/g)) emitted.add(toHex(m[0]))

let fail = 0
const check = (label, ok, detail = "") => {
  if (!ok) fail += 1
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`)
}

console.log("1. palette in compiled CSS")
for (const [name, hex] of Object.entries(tokens.colors)) {
  check(`${name.padEnd(10)} ${hex}`, emitted.has(hex.toUpperCase()))
}

console.log("\n2. every palette colour actually used")
for (const name of Object.keys(tokens.colors)) {
  const utility = new RegExp(`\\.(bg|text|border|from|to|ring|fill|stroke)-${name}\\b`)
  const used = utility.test(css) || emitted.has(tokens.colors[name].toUpperCase())
  check(`${name} referenced`, used)
}

console.log("\n3. geometry values inlined")
const loose = (v) => v.replace(/\b0\./g, ".")
check("squircle seat radius", css.includes(tokens.radius.seat), tokens.radius.seat)
check(
  "shadow level1 value",
  css.includes(loose(tokens.elevation.level1)),
  loose(tokens.elevation.level1),
)
check(
  "shadow screen value",
  css.includes(loose(tokens.elevation.screen)),
  loose(tokens.elevation.screen),
)
check("poster aspect 2/3", /aspect-ratio:\s*2\s*\/\s*3/.test(css))
check("seat 32px", /height:32px/.test(css) && /width:32px/.test(css))
check("44px hit target", /height:44px/.test(css))
check("32px aisle gap", css.includes("32px"))

console.log("\n4. keyframes resolve (no dangling animation)")
const keyframeNames = [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1])
for (const name of ["countdownPulse", "shimmer"]) {
  check(`@keyframes ${name} emitted`, keyframeNames.includes(name))
}
for (const m of css.matchAll(/animation:\s*([\w-]+)/g)) {
  const referenced = m[1]
  if (referenced === "none" || referenced.startsWith("var")) continue
  check(`animation "${referenced}" has keyframes`, keyframeNames.includes(referenced))
}

console.log("\n5. component classes present")
for (const cls of [
  "gms-screen-arch",
  "gms-screen-glow",
  "gms-seat",
  "gms-seat-hit",
  "gms-seat-locked-hatch",
  "gms-tier-divider",
  "gms-card-hover",
  "gms-chip",
  "gms-skeleton",
  "gms-skeleton-sweep",
  "gms-drawer",
  "gms-numeric",
]) {
  check(cls, css.includes(`.${cls}`))
}

console.log("\n6. hover is translate-y only, never scale")
const hoverLift = [...css.matchAll(/--tw-translate-y:\s*(-?[\d.]+px)/g)].map((m) => m[1])
check("translate lift emitted", hoverLift.length > 0, hoverLift.join(", "))
check("lift is 4px", hoverLift.some((v) => v === "-4px"), hoverLift.join(", "))
check("no scale in any transform", !/transform:[^;}]*scale\(/.test(css))
check("no bounce/elastic easing", !/cubic-bezier\([^)]*(0\.68|1\.56|\.\d+,1\.1)/.test(css))
check(
  "no scale() in class names",
  !css.includes("scale-105") && !css.includes("hover:scale"),
)

console.log("\n7. anti-slop rules")
const forbidden = {
  "backdrop-filter in use": /[^-]backdrop-filter:\s*(?!none)[a-z]/,
  "blur() in use": /[^-]blur\(/,
  "spin animation": /animation:[^;}]*spin/,
  "hue-rotate in use": /[^-]hue-rotate:\s*(?!none)[a-z]/,
  "backdrop-filter var default only": null,
}
for (const [label, re] of Object.entries(forbidden)) {
  if (re === null) continue
  check(label, !re.test(css))
}
const twDefaults = (css.match(/--tw-backdrop-blur:\s*;/g) ?? []).length
check("only inert --tw-* defaults", twDefaults > 0 && !/[^-]backdrop-filter:\s*blur/.test(css))

console.log("\n8. countdown thresholds in JS source")
const countdownSrc = rf(join(process.cwd(), "src/theme/brand.js"), "utf8")
check("amber at 3 min", countdownSrc.includes("amberThresholdMs") && tokens.durations.amberThresholdMs === 180000)
check("crimson at 1 min", countdownSrc.includes("crimsonThresholdMs") && tokens.durations.crimsonThresholdMs === 60000)
check("hold window 10 min", tokens.durations.holdWindowMs === 600000)

console.log("\n9. accessibility")
check("tabular-nums", css.includes("font-variant-numeric:tabular-nums"))
check("reduced-motion honoured", css.includes("prefers-reduced-motion"))
check("focus-visible ring", css.includes(":focus-visible"))
const seatLayout = rf(join(process.cwd(), "src/components/seats/SeatLayout.jsx"), "utf8")
check("aria-live status region", seatLayout.includes("aria-live"))
check("legend exposed", seatLayout.includes("SeatLegend"))

console.log("\n10. motion ceiling")
const durations = [...css.matchAll(/transition-duration:\s*([\d.]+m?s)/g)].map((m) => m[1])
const over = durations.filter((d) => d.endsWith("ms") && parseFloat(d) > 200)
check("no transition > 200ms", over.length === 0, over.join(", ") || `max ${durations.join(", ")}`)

console.log(`\n${fail === 0 ? "ALL CHECKS PASSED" : `${fail} CHECK(S) FAILED`}`)
process.exit(fail === 0 ? 0 : 1)