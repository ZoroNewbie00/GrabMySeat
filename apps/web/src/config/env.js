/**
 * Environment configuration.
 *
 * Reads REACT_APP_* values from CRA's process.env injection, validates them at
 * startup, and exports a frozen config object. No other file reads process.env.
 *
 * Citation: backend/internal/config/config.go:Load (MAX_SEATS_PER_BOOKING default 10),
 *           backend/internal/handlers/router.go:NewRouter (all routes under /api).
 */

const DEFAULT_API_BASE = "/api";
const DEFAULT_MAX_SEATS = 10;
const DEFAULT_POLL_MS = 5000;
const HARD_SEAT_CAP = 10; // backend/internal/config/config.go:Load default

function positiveInteger(value, name) {
  if (!/^\d+$/.test(value) || Number(value) <= 0) {
    throw new Error(`${name} must be a positive integer, got "${value}".`);
  }
  return Number(value);
}

/**
 * @param {Record<string, string | undefined>} values
 */
export function resolveEnvironment(values) {
  const apiBase =
    (values.REACT_APP_API_BASE || DEFAULT_API_BASE).replace(/\/+$/, "") ||
    DEFAULT_API_BASE;

  const configuredSeats = values.REACT_APP_MAX_SEATS
    ? positiveInteger(values.REACT_APP_MAX_SEATS, "REACT_APP_MAX_SEATS")
    : DEFAULT_MAX_SEATS;

  const seatPollMs = values.REACT_APP_SEAT_POLL_MS
    ? positiveInteger(values.REACT_APP_SEAT_POLL_MS, "REACT_APP_SEAT_POLL_MS")
    : DEFAULT_POLL_MS;

  return Object.freeze({
    apiBase,
    maxSeats: Math.min(configuredSeats, HARD_SEAT_CAP),
    seatPollMs,
    debugHttp:
      values.NODE_ENV === "development" &&
      values.REACT_APP_DEBUG_HTTP === "true",
    googleClientId: values.REACT_APP_GOOGLE_CLIENT_ID || "",
    razorpayKey: values.REACT_APP_RAZORPAY_KEY || "",
    tmdbApiKey: values.REACT_APP_API_KEY || "",
  });
}

export const environment = resolveEnvironment(process.env);
