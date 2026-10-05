import tokens from "./tokens.json"

export const colors = tokens.colors
export const fontStack = tokens.fontStack
export const fontSize = tokens.fontSize
export const spacing = tokens.spacing
export const radius = tokens.radius
export const elevation = tokens.elevation
export const motion = tokens.motion
export const geometry = tokens.geometry
export const durations = tokens.durations

export const SEAT_STATES = ["AVAILABLE", "SELECTED", "LOCKED", "BOOKED"]
export const SEAT_TIERS = ["RECLINER", "PRIME", "CLASSIC"]
export const CERTIFICATE_RATINGS = ["U", "U/A", "A"]

export const seatStateClass = {
  AVAILABLE: {
    seat: "bg-surface border border-line hover:border-inkSubtle",
    label: "text-inkSubtle",
  },
  SELECTED: {
    seat: "bg-primary border border-primary text-onPrimary",
    label: "text-inkStrong",
  },
  LOCKED: {
    seat: "bg-surface border border-dashed border-warning text-inkSubtle cursor-not-allowed",
    label: "text-warning",
  },
  BOOKED: {
    seat: "bg-muted border border-muted text-inkSubtle cursor-not-allowed",
    label: "text-inkSubtle",
  },
}

export const tierMeta = {
  RECLINER: { label: "Recliner", blurb: "First rows, extra legroom" },
  PRIME: { label: "Prime", blurb: "Best sightline" },
  CLASSIC: { label: "Classic", blurb: "Standard seating" },
}

export function countdownTone(remainingMs) {
  if (remainingMs <= 0) return "expired"
  if (remainingMs <= durations.crimsonThresholdMs) return "crimson"
  if (remainingMs <= durations.amberThresholdMs) return "amber"
  return "neutral"
}

export const countdownClass = {
  neutral: "bg-surface border border-line text-inkStrong",
  amber: "bg-warning text-onPrimary border border-warning",
  crimson: "bg-danger text-onPrimary border border-danger animate-countdown-pulse",
  expired: "bg-danger text-onPrimary border border-danger",
}

export function formatDuration(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
}

export function formatINR(paise) {
  const rupees = paise / 100
  const decimals = rupees % 1 === 0 ? 0 : 2
  return `₹${rupees.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: 2,
  })}`
}

const SPOKEN_STATE = {
  AVAILABLE: "available",
  SELECTED: "selected by you",
  LOCKED: "locked by another customer",
  BOOKED: "booked",
}

export function seatAriaLabel(row, number, state) {
  return `Row ${row}, seat ${number}, ${SPOKEN_STATE[state] ?? String(state).toLowerCase()}`
}

export function isInteractiveSeat(state) {
  return state === "AVAILABLE" || state === "SELECTED"
}

export const brand = {
  tokens,
  colors,
  fontStack,
  fontSize,
  spacing,
  radius,
  elevation,
  motion,
  geometry,
  durations,
  seatStateClass,
  tierMeta,
  countdownClass,
  countdownTone,
  formatDuration,
  formatINR,
  seatAriaLabel,
  isInteractiveSeat,
  SEAT_STATES,
  SEAT_TIERS,
  CERTIFICATE_RATINGS,
}

export default brand