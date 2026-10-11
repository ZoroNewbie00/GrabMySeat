/**
 * Booking service — lock, confirm, cancel, history, refund-preview, food.
 *
 * Citations:
 *   backend/internal/handlers/checkout.go — ConfirmBooking, CancelBooking, RefundPreview, AddFood, Bookings, Booking
 *   backend/internal/handlers/router.go:registerCustomer — customer endpoints
 *   backend/internal/models/api.go — ConfirmRequest, ConfirmResponse, CancelResult, BookingDetail, BookingSummary
 */

import { request } from "../lib/http/client";
import { environment } from "../config/env";

const MAX_SEATS = 10;

/**
 * Build a lock request body. IDs are de-duplicated, validated, and sorted ascending.
 * @param {number[]} showSeatIds Array of show_seat_id values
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
    throw new Error("Seat ids must be positive safe integers.");
  }

  return { seat_ids: ids };
}

/**
 * List the current user's bookings.
 * Citation: backend/internal/handlers/checkout.go:Bookings — GET /api/bookings
 * @returns {Promise<Array<import('../models').BookingSummary>>}
 */
export async function listBookings() {
  const res = await request("/bookings");
  return Array.isArray(res.bookings) ? res.bookings : [];
}

/**
 * Get booking details (including e-ticket).
 * Citation: backend/internal/handlers/checkout.go:Booking — GET /api/bookings/:bookingID
 * @param {number} bookingId
 * @returns {Promise<import('../models').BookingDetail>}
 */
export async function getBooking(bookingId) {
  return request(`/bookings/${encodeURIComponent(bookingId)}`);
}

/**
 * Confirm a pending booking (make payment).
 * Citation: backend/internal/handlers/checkout.go:ConfirmBooking — POST /api/bookings/:bookingID/confirm
 * Only coupon_code and method are sent; price is computed server-side.
 *
 * @param {number} bookingId
 * @param {{ couponCode?: string, method: "MOCK_UPI" | "MOCK_CARD" | "MOCK_WALLET" }} data
 * @param {{ idempotencyKey?: string }} [options]
 * @returns {Promise<import('../models').ConfirmResponse>}
 */
export async function confirmBooking(bookingId, data, options = {}) {
  const body = { method: data.method };
  if (data.couponCode && data.couponCode.trim()) {
    body.coupon_code = data.couponCode.trim().toUpperCase();
  }

  return request(`/bookings/${encodeURIComponent(bookingId)}/confirm`, {
    method: "POST",
    body,
    idempotencyKey: options.idempotencyKey,
  });
}

/**
 * Cancel a booking.
 * Citation: backend/internal/handlers/checkout.go:CancelBooking — POST /api/bookings/:bookingID/cancel
 * @param {number} bookingId
 * @param {string} [reason]
 * @returns {Promise<import('../models').CancelResult>}
 */
export async function cancelBooking(bookingId, reason = "") {
  const body = {};
  if (reason && reason.trim()) {
    body.reason = reason.trim().slice(0, 200);
  }
  return request(`/bookings/${encodeURIComponent(bookingId)}/cancel`, {
    method: "POST",
    body: Object.keys(body).length > 0 ? body : undefined,
  });
}

/**
 * Preview refund for a booking prior to cancellation.
 * Citation: backend/internal/handlers/checkout.go:RefundPreview — GET /api/bookings/:bookingID/refund-preview
 * @param {number} bookingId
 * @returns {Promise<{ booking_id: number, refund_amount: string }>}
 */
export async function refundPreview(bookingId) {
  return request(`/bookings/${encodeURIComponent(bookingId)}/refund-preview`);
}

/**
 * Add food to a pending booking.
 * Citation: backend/internal/handlers/checkout.go:AddFood — POST /api/bookings/:bookingID/food
 * No price sent; server snapshots unit price.
 *
 * @param {number} bookingId
 * @param {{ itemId: number, quantity: number }} data
 * @returns {Promise<{ booking_id: number, total_amount: string }>}
 */
export async function addFood(bookingId, data) {
  return request(`/bookings/${encodeURIComponent(bookingId)}/food`, {
    method: "POST",
    body: {
      item_id: data.itemId,
      quantity: data.quantity,
    },
  });
}
