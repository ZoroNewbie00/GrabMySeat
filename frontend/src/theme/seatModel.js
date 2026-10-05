import { SEAT_TIERS } from "./brand.js"

const AISLE_AFTER = new Set([2, 10])

export const ROW_IDS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K"]

export const TIER_ROWS = {
  RECLINER: ["A", "B"],
  PRIME: ["C", "D", "E", "F", "G"],
  CLASSIC: ["H", "I", "J", "K"],
}

export function rowsForTier(tier) {
  return TIER_ROWS[tier] ?? []
}

export function columnsForSeatCount(count) {
  const columns = []
  for (let index = 1; index <= count; index += 1) {
    columns.push("32px")
    if (AISLE_AFTER.has(index) && index !== count) columns.push("32px")
  }
  return columns.join(" ")
}

export function groupRowsByTier(rows) {
  const byTier = new Map(SEAT_TIERS.map((tier) => [tier, []]))

  for (const row of rows) {
    const tier = SEAT_TIERS.includes(row.tier) ? row.tier : "CLASSIC"
    byTier.get(tier).push(row)
  }

  return SEAT_TIERS.map((tier) => ({
    tier,
    rows: byTier.get(tier),
  })).filter((group) => group.rows.length > 0)
}

export function normaliseSeat(seat) {
  const id = seat.id ?? seat.seat_id ?? `${seat.row}${seat.number}`
  return {
    id: String(id),
    row: seat.row,
    number: seat.number,
    status: seat.status ?? seat.state ?? "AVAILABLE",
    tier: seat.tier ?? "CLASSIC",
    lockedBy: seat.locked_by ?? seat.lockedBy ?? null,
    expiresAt: seat.expires_at ?? seat.expiresAt ?? null,
  }
}

export function normaliseRows(rows) {
  return (rows ?? []).map((row) => ({
    id: row.id ?? row.row_id ?? row.rowId ?? row.row,
    tier: row.tier ?? "CLASSIC",
    seats: (row.seats ?? []).map(normaliseSeat),
  }))
}

export function priceForTier(tier, basePricePaise) {
  const multiplier = tier === "RECLINER" ? 1.6 : tier === "PRIME" ? 1.25 : 1
  return Math.round(basePricePaise * multiplier)
}

export function totalForSeats(selectedSeats, basePricePaise) {
  return selectedSeats.reduce((sum, seat) => sum + priceForTier(seat.tier, basePricePaise), 0)
}