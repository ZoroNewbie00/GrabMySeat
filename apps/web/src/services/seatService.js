/**
 * Seat service — lock, release, seat stream.
 *
 * Citations:
 *   backend/internal/handlers/lock.go:lockRequest — { seat_ids: []int64 } where seat_ids are SHOW_SEAT ids
 *   backend/internal/handlers/lock.go:LockSeats — POST /api/shows/:id/lock
 *   backend/internal/handlers/lock.go:ReleaseLock — DELETE /api/holds/:bookingID
 *   backend/internal/handlers/lock.go:PendingBooking — GET /api/bookings/pending
 *   backend/internal/handlers/stream.go:StreamSeats — GET /api/shows/:id/seats/stream (SSE, public, no token)
 *   backend/internal/handlers/stream.go:StreamStats — GET /api/shows/:id/seats/stream/stats
 *   backend/internal/models/api.go:LockResponse, SeatUpdateEvent
 */

import { request } from "../lib/http/client";
import { environment } from "../config/env";

const MAX_SEATS = 10; // backend/internal/config/config.go:Load default

/**
 * Build a lock request body. IDs are de-duplicated, validated, and sorted ascending.
 * The backend uses show_seat_id, not seat_id, for locking.
 *
 * Citation: backend/internal/handlers/lock.go:lockRequest — SeatIDs []int64 `json:"seat_ids"`
 *           The comment says "SeatIDs are show_seat ids from the seat map"
 *
 * @param {number[]} showSeatIds  Array of show_seat_id values from the seat map
 * @returns {{ seat_ids: number[] }}
 */
export function buildLockRequest(showSeatIds) {
  if (!Array.isArray(showSeatIds)) {
    throw new Error("Seat ids must be an array.");
  }
  const ids = [...new Set(showSeatIds)].sort((a, b) => a - b);
  if (ids.length === 0) {
    throw new Error("Select at least one seat.");
  }
  if (ids.length > Math.min(environment.maxSeats, MAX_SEATS)) {
    throw new Error(`Select no more than ${Math.min(environment.maxSeats, MAX_SEATS)} seats.`);
  }
  if (ids.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
    throw new Error("Seat ids must be positive integers.");
  }
  return { seat_ids: ids };
}

/**
 * Lock seats for a show.
 *
 * @param {number} showId
 * @param {number[]} showSeatIds
 * @param {{ idempotencyKey?: string, signal?: AbortSignal }} [options]
 * @returns {Promise<import('../models').LockResponse>}
 */
export async function lockSeats(showId, showSeatIds, options = {}) {
  const body = buildLockRequest(showSeatIds);
  return request(`/shows/${encodeURIComponent(showId)}/lock`, {
    method: "POST",
    body,
    idempotencyKey: options.idempotencyKey,
    signal: options.signal,
  });
}

/**
 * Release a lock (abandon checkout).
 *
 * @param {number} bookingId
 * @returns {Promise<null>}
 */
export async function releaseLock(bookingId) {
  return request(`/holds/${encodeURIComponent(bookingId)}`, {
    method: "DELETE",
  });
}

/**
 * Check for a pending (LOCKED) booking for the current user.
 *
 * @returns {Promise<import('../models').BookingSummary|null>}
 */
export async function pendingBooking() {
  try {
    return await request("/bookings/pending");
  } catch (err) {
    // 404 means no pending booking — not an error
    if (err && err.status === 404) return null;
    throw err;
  }
}

/**
 * SSE stream URL for a show's seat updates.
 * Public and unauthenticated — no token in the URL.
 *
 * @param {number} showId
 * @returns {string}
 */
export function seatStreamUrl(showId) {
  return `${environment.apiBase}/shows/${encodeURIComponent(showId)}/seats/stream`;
}

/**
 * Get stream stats for a show.
 * @param {number} showId
 */
export async function streamStats(showId) {
  return request(`/shows/${encodeURIComponent(showId)}/seats/stream/stats`);
}
