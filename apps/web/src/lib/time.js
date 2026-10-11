/**
 * Time utilities.
 *
 * The backend's MySQL server uses Asia/Kolkata (+05:30) and Go's time.Time
 * serialises with an offset (e.g. "2025-06-15T18:30:00+05:30").
 *
 * Citation: backend/internal/models/api.go — all time.Time fields.
 */

const IST = "Asia/Kolkata";

/**
 * Parse a server timestamp string into a Date.
 * Accepts offset-aware ("2025-06-15T18:30:00+05:30") and UTC ("...Z").
 * Never constructs dates by string concatenation.
 *
 * @param {string} isoString
 * @returns {Date}
 */
export function parseServerTime(isoString) {
  if (typeof isoString !== "string" || !isoString) {
    throw new Error(`Invalid timestamp: ${JSON.stringify(isoString)}`);
  }
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Unparseable timestamp: ${JSON.stringify(isoString)}`);
  }
  return d;
}

/**
 * Format a Date for display in Asia/Kolkata timezone.
 *
 * @param {Date} date
 * @param {Intl.DateTimeFormatOptions} [options]
 * @returns {string}
 */
export function formatIST(date, options = {}) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST,
    dateStyle: "medium",
    timeStyle: "short",
    ...options,
  }).format(date);
}

/**
 * Format a date for day display (e.g. "Sun, 15 Jun").
 * @param {Date} date
 * @returns {string}
 */
export function formatDay(date) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(date);
}

/**
 * Format a time for display (e.g. "6:30 PM").
 * @param {Date} date
 * @returns {string}
 */
export function formatTime(date) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

/**
 * Format a date as ISO date string in IST (YYYY-MM-DD).
 * Used for date filter query params.
 *
 * @param {Date} date
 * @returns {string}
 */
export function toISTDateString(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  return parts; // en-CA gives YYYY-MM-DD
}

/**
 * Calculate remaining seconds until a deadline, accounting for server clock offset.
 *
 * @param {Date|string} lockedUntil  Server-authored deadline
 * @param {number} clockOffsetMs  serverClockOffsetMs from the HTTP client
 * @returns {number} Seconds remaining (0 if expired)
 */
export function remainingSeconds(lockedUntil, clockOffsetMs) {
  const deadline =
    typeof lockedUntil === "string"
      ? parseServerTime(lockedUntil).getTime()
      : lockedUntil.getTime();
  const adjustedNow = Date.now() + clockOffsetMs;
  const diff = Math.max(0, Math.floor((deadline - adjustedNow) / 1000));
  return diff;
}

/**
 * Format seconds as MM:SS for countdown display.
 *
 * @param {number} totalSeconds
 * @returns {string}
 */
export function formatCountdown(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
