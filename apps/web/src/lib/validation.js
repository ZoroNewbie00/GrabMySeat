/**
 * Client-side validation rules mirroring the backend.
 * Every rule cites the backend source. The server stays authoritative;
 * these only provide fast feedback.
 *
 * Citations:
 *   backend/internal/handlers/auth.go:registerRequest — name 2-80, email max 254, password 10-72, phone max 20
 *   backend/internal/models/api.go:AddReviewRequest — rating 1-10, comment max 1000
 *   backend/internal/models/api.go:AddFoodRequest — quantity 1-10
 *   backend/internal/models/api.go:JoinWaitlistRequest — seats_wanted 1-10
 *   backend/internal/models/api.go:ConfirmRequest — method oneof MOCK_UPI MOCK_CARD MOCK_WALLET
 *   backend/internal/handlers/checkout.go:cancelRequest — reason max 200
 *   backend/internal/handlers/admin.go:ScanTicket — ticket_code 32 hex chars
 *   backend/internal/config/config.go:Load — MAX_SEATS_PER_BOOKING default 10
 */

import { environment } from "../config/env";

// ── Constants (from backend sources) ────────────────────────────────────────

export const NAME_MIN = 2;   // auth.go:registerRequest binding:"min=2"
export const NAME_MAX = 80;  // auth.go:registerRequest binding:"max=80"
export const EMAIL_MAX = 254; // auth.go:registerRequest binding:"max=254"
export const PASSWORD_MIN_BYTES = 10; // auth.go:registerRequest binding:"min=10"
export const PASSWORD_MAX_BYTES = 72; // auth.go:registerRequest binding:"max=72"
export const PHONE_MAX = 20; // auth.go:registerRequest binding:"max=20"
export const RATING_MIN = 1; // api.go:AddReviewRequest binding:"min=1"
export const RATING_MAX = 10; // api.go:AddReviewRequest binding:"max=10"
export const COMMENT_MAX = 1000; // api.go:AddReviewRequest binding:"max=1000"
export const FOOD_QTY_MIN = 0; // 0 removes the item; 1..10 sets quantity
export const FOOD_QTY_MAX = 10; // api.go:AddFoodRequest binding:"max=10"
export const WAITLIST_SEATS_MIN = 1; // api.go:JoinWaitlistRequest binding:"min=1"
export const WAITLIST_SEATS_MAX = 10; // api.go:JoinWaitlistRequest binding:"max=10"
export const CANCEL_REASON_MAX = 200; // checkout.go:cancelRequest binding:"max=200"
export const SEARCH_MAX = 50;
export const PAGE_SIZE_MAX = 100;

export const COUPON_PATTERN = /^[A-Z0-9_-]{3,20}$/;
export const TICKET_CODE_PATTERN = /^[0-9a-f]{32}$/;
export const PAYMENT_METHODS = ["MOCK_UPI", "MOCK_CARD", "MOCK_WALLET"];

const encoder =
  typeof TextEncoder !== "undefined"
    ? new TextEncoder()
    : { encode: (str) => Buffer.from(str, "utf-8") };

// ── Validators ──────────────────────────────────────────────────────────────

export function validateName(name) {
  if (typeof name !== "string") return "Name is required.";
  const trimmed = name.trim();
  if (trimmed.length < NAME_MIN) return `Name must be at least ${NAME_MIN} characters.`;
  if (trimmed.length > NAME_MAX) return `Name must be at most ${NAME_MAX} characters.`;
  return null;
}

export function validateEmail(email) {
  if (typeof email !== "string") return "Email is required.";
  const trimmed = email.trim();
  if (!trimmed) return "Email is required.";
  if (trimmed.length > EMAIL_MAX) return `Email must be at most ${EMAIL_MAX} characters.`;
  // Basic format check; the server uses Go's email validator
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return "Enter a valid email address.";
  return null;
}

export function validatePassword(password, email) {
  if (typeof password !== "string") return "Password is required.";
  const byteLen = encoder.encode(password).length;
  if (byteLen < PASSWORD_MIN_BYTES) return `Password must be at least ${PASSWORD_MIN_BYTES} characters.`;
  if (byteLen > PASSWORD_MAX_BYTES) return `Password must be at most ${PASSWORD_MAX_BYTES} characters.`;
  if (email && password.toLowerCase() === email.toLowerCase()) {
    return "Password must not be the same as your email.";
  }
  return null;
}

export function validatePhone(phone) {
  if (!phone) return null; // optional
  if (phone.length > PHONE_MAX) return `Phone must be at most ${PHONE_MAX} characters.`;
  return null;
}

export function validateSeatIds(ids) {
  if (!Array.isArray(ids) || ids.length === 0) return "Select at least one seat.";
  if (ids.length > environment.maxSeats) return `Select no more than ${environment.maxSeats} seats.`;
  if (ids.some((id) => !Number.isSafeInteger(id) || id <= 0)) return "Invalid seat selection.";
  return null;
}

export function validateRating(rating) {
  if (typeof rating !== "number" || !Number.isInteger(rating)) return "Rating is required.";
  if (rating < RATING_MIN || rating > RATING_MAX) return `Rating must be between ${RATING_MIN} and ${RATING_MAX}.`;
  return null;
}

export function validateComment(comment) {
  if (!comment) return null;
  if (comment.length > COMMENT_MAX) return `Comment must be at most ${COMMENT_MAX} characters.`;
  return null;
}

export function validateFoodQuantity(qty) {
  if (!Number.isInteger(qty) || qty < FOOD_QTY_MIN || qty > FOOD_QTY_MAX) {
    return `Quantity must be between ${FOOD_QTY_MIN} and ${FOOD_QTY_MAX}.`;
  }
  return null;
}

export function validateCouponCode(code) {
  if (!code) return null; // optional
  if (!COUPON_PATTERN.test(code)) return "Invalid coupon code format.";
  return null;
}

export function validatePaymentMethod(method) {
  if (!PAYMENT_METHODS.includes(method)) {
    return `Payment method must be one of: ${PAYMENT_METHODS.join(", ")}`;
  }
  return null;
}

export function validateTicketCode(code) {
  if (typeof code !== "string" || !TICKET_CODE_PATTERN.test(code)) {
    return "Ticket code must be exactly 32 hexadecimal characters.";
  }
  return null;
}

export function validateCancelReason(reason) {
  if (!reason) return null;
  if (reason.length > CANCEL_REASON_MAX) return `Reason must be at most ${CANCEL_REASON_MAX} characters.`;
  return null;
}

export function validateSearchQuery(query) {
  if (!query) return null;
  if (query.trim().length > SEARCH_MAX) return `Search query too long (max ${SEARCH_MAX}).`;
  return null;
}
