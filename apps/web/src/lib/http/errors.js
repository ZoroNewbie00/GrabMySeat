/**
 * Error handling for every HTTP status and error code the backend can emit.
 *
 * Citations:
 *   backend/internal/dberr/dberr.go — stable error codes and status mapping
 *   backend/internal/models/api.go:APIError — wire shape { error, code, details?, request_id? }
 *   backend/internal/handlers/checkout.go:ConfirmBooking — Idempotent-Replay header
 *   backend/internal/middleware/security.go:CORS — X-Request-ID exposed
 */

// ── Error codes from the backend ────────────────────────────────────────────
export const ErrorCode = Object.freeze({
  BAD_REQUEST: "BAD_REQUEST",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  SEAT_UNAVAILABLE: "SEAT_UNAVAILABLE",
  SEAT_LIMIT: "SEAT_LIMIT",
  LOCK_EXPIRED: "LOCK_EXPIRED",
  COUPON_INVALID: "COUPON_INVALID",
  DUPLICATE: "DUPLICATE",
  INVALID_VALUE: "INVALID_VALUE",
  PAYMENT_FAILED: "PAYMENT_FAILED",
  RATE_LIMITED: "RATE_LIMITED",
  INTERNAL: "INTERNAL",
  RETRY: "RETRY",
  METHOD_NOT_ALLOWED: "METHOD_NOT_ALLOWED",
  // Synthetic (client-only)
  NETWORK: "NETWORK",
  TIMEOUT: "TIMEOUT",
  ABORTED: "ABORTED",
  UNKNOWN: "UNKNOWN",
});

/**
 * Parse a backend error response into a normalised ApiError.
 *
 * @param {number} status  HTTP status code (0 for network failure)
 * @param {object} payload Parsed JSON body or {}
 * @returns {{ status: number, code: string, message: string, requestId: string|null, details: object|null, retryAfterSec: number|null }}
 */
export function toApiError(status, payload = {}) {
  return {
    status,
    code: typeof payload.code === "string" ? payload.code : ErrorCode.UNKNOWN,
    message: typeof payload.error === "string" ? payload.error : "Request failed.",
    requestId:
      typeof payload.request_id === "string" ? payload.request_id : null,
    details: payload.details != null ? payload.details : null,
    retryAfterSec: null,
  };
}

/**
 * User-facing error descriptor. Every code has an explicit mapping; a missing
 * mapping is a test failure (see errors.test.js).
 *
 * @param {{ status: number, code: string, message: string, requestId: string|null, details: object|null }} err
 * @returns {{ severity: string, title: string, message: string, action: string, field?: string, requestId: string|null }}
 */
export function describeApiError(err, context = null) {
  switch (err.code) {
    case ErrorCode.BAD_REQUEST:
      return {
        severity: "warning",
        title: "Invalid input",
        message: err.message || "Please check your input.",
        action: "inline",
        requestId: err.requestId,
      };

    case ErrorCode.UNAUTHORIZED:
      if (context === "login") {
        return {
          severity: "error",
          title: "Sign-in failed",
          message: err.message || "Email or password is incorrect.",
          action: "inline",
          requestId: err.requestId,
        };
      }
      return {
        severity: "error",
        title: "Session expired",
        message: "Please sign in again.",
        action: "login",
        requestId: err.requestId,
      };

    case ErrorCode.FORBIDDEN:
      return {
        severity: "error",
        title: "Access denied",
        message: err.message || "You don't have access to this.",
        action: "none",
        requestId: err.requestId,
      };

    case ErrorCode.NOT_FOUND:
      return {
        severity: "info",
        title: "Not found",
        message: "That item is not available.",
        action: "none",
        requestId: err.requestId,
      };

    case ErrorCode.SEAT_UNAVAILABLE:
      return {
        severity: "warning",
        title: "Seats changed",
        message: "Some selected seats are no longer available.",
        action: "refresh-seats",
        requestId: err.requestId,
      };

    case ErrorCode.SEAT_LIMIT:
      return {
        severity: "warning",
        title: "Too many seats",
        message: "You can select up to 10 seats per booking.",
        action: "inline",
        requestId: err.requestId,
      };

    case ErrorCode.LOCK_EXPIRED:
      return {
        severity: "warning",
        title: "Your hold expired",
        message: "Return to the seat map and choose again.",
        action: "refresh-seats",
        requestId: err.requestId,
      };

    case ErrorCode.COUPON_INVALID:
      return {
        severity: "warning",
        title: "Invalid coupon",
        message: err.message || "That coupon code is not valid.",
        action: "inline",
        field: "coupon_code",
        requestId: err.requestId,
      };

    case ErrorCode.DUPLICATE:
      return {
        severity: "warning",
        title: "Already submitted",
        message: "This action was already submitted.",
        action: "none",
        requestId: err.requestId,
      };

    case ErrorCode.INVALID_VALUE:
      return {
        severity: "warning",
        title: "Invalid value",
        message: err.message || "A value is no longer valid. Please refresh.",
        action: "refetch",
        requestId: err.requestId,
      };

    case ErrorCode.PAYMENT_FAILED:
      return {
        severity: "error",
        title: "Payment failed",
        message: "Payment could not be processed. Your seats are still held.",
        action: "retry",
        requestId: err.requestId,
      };

    case ErrorCode.RATE_LIMITED:
      return {
        severity: "warning",
        title: "Please wait",
        message: "Too many requests. Try again shortly.",
        action: "wait",
        requestId: err.requestId,
      };

    case ErrorCode.RETRY:
      return {
        severity: "warning",
        title: "Seats are busy",
        message: "Seats are busy, try again.",
        action: "retry",
        requestId: err.requestId,
      };

    case ErrorCode.INTERNAL:
      return {
        severity: "error",
        title: "Something went wrong",
        message: "Please try again later.",
        action: "none",
        requestId: err.requestId,
      };

    case ErrorCode.METHOD_NOT_ALLOWED:
      return {
        severity: "error",
        title: "Method not allowed",
        message: "That action is not supported.",
        action: "none",
        requestId: err.requestId,
      };

    case ErrorCode.NETWORK:
      return {
        severity: "error",
        title: "Connection lost",
        message: "Can't reach the server.",
        action: "retry",
        requestId: null,
      };

    case ErrorCode.TIMEOUT:
      return {
        severity: "error",
        title: "Request timed out",
        message: "The server took too long. Please try again.",
        action: "retry",
        requestId: null,
      };

    case ErrorCode.ABORTED:
      return {
        severity: "info",
        title: "Request cancelled",
        message: "",
        action: "none",
        requestId: null,
      };

    default:
      break;
  }

  // Fall back by HTTP status class (defensive 422/423 handling per contract)
  if (err.status === 422) {
    return {
      severity: "warning",
      title: "Invalid input",
      message: err.message || "Please check your input.",
      action: "inline",
      requestId: err.requestId,
    };
  }
  if (err.status === 423) {
    // Treat as SEAT_UNAVAILABLE per the contract; the backend does not emit 423.
    return {
      severity: "warning",
      title: "Seats changed",
      message: "Some selected seats are no longer available.",
      action: "refresh-seats",
      requestId: err.requestId,
    };
  }
  if (err.status === 429) {
    return {
      severity: "warning",
      title: "Please wait",
      message: "Too many requests.",
      action: "wait",
      requestId: err.requestId,
    };
  }
  if (err.status >= 500) {
    return {
      severity: "error",
      title: "Something went wrong",
      message: "Please try again later.",
      action: "none",
      requestId: err.requestId,
    };
  }
  if (err.status >= 400) {
    return {
      severity: "error",
      title: "Request failed",
      message: err.message,
      action: "none",
      requestId: err.requestId,
    };
  }

  return {
    severity: "error",
    title: "Request failed",
    message: err.message || "An unexpected error occurred.",
    action: "none",
    requestId: err.requestId,
  };
}

/**
 * Check whether an error object is an ApiError produced by this module.
 */
export function isApiError(err) {
  return (
    err != null &&
    typeof err === "object" &&
    typeof err.status === "number" &&
    typeof err.code === "string"
  );
}
