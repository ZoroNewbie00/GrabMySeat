// Package dberr is the single translation point between Go errors, MySQL errors
// and HTTP responses.
//
// The contract this package exists to keep:
//
//   - A client never receives raw MySQL text, SQL, or a stack trace.
//   - Every failure has one stable machine-readable Code the frontend switches
//     on, so the UI never has to pattern-match an English sentence.
//   - A SIGNAL SQLSTATE '45000' raised by a trigger or DEFINER procedure becomes
//     the same shape as a validation failure raised in Go, so the frontend has
//     one code path for "the database said no".
package dberr

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"strings"

	"github.com/go-sql-driver/mysql"

	"github.com/grabmyseat/backend/internal/models"
)

// Code is the stable machine-readable error token.
type Code string

// The error taxonomy. These strings are part of the API contract: the frontend
// switches on them, so renaming one is a breaking change.
const (
	CodeBadRequest      Code = "BAD_REQUEST"
	CodeUnauthorized    Code = "UNAUTHORIZED"
	CodeForbidden       Code = "FORBIDDEN"
	CodeNotFound        Code = "NOT_FOUND"
	CodeConflict        Code = "CONFLICT"
	CodeSeatUnavailable Code = "SEAT_UNAVAILABLE"
	CodeSeatLimit       Code = "SEAT_LIMIT"
	CodeLockExpired     Code = "LOCK_EXPIRED"
	CodeCouponInvalid   Code = "COUPON_INVALID"
	CodeDuplicate       Code = "DUPLICATE"
	CodeInvalidValue    Code = "INVALID_VALUE"
	CodeRetry           Code = "RETRY"
	CodeRateLimited     Code = "RATE_LIMITED"
	CodePaymentFailed   Code = "PAYMENT_FAILED"
	CodeTimeout         Code = "TIMEOUT"
	CodeInternal        Code = "INTERNAL"
)

// Error is an API-safe error carrying an HTTP status, a stable code and
// optional structured details.
type Error struct {
	Status  int
	Code    Code
	Message string
	Details map[string]any

	// cause is kept for the server-side log only and is never serialised.
	cause error
}

// Error implements the error interface.
func (e *Error) Error() string {
	if e.cause != nil {
		return fmt.Sprintf("%s: %s: %v", e.Code, e.Message, e.cause)
	}
	return fmt.Sprintf("%s: %s", e.Code, e.Message)
}

// Unwrap exposes the underlying cause to errors.Is and errors.As.
func (e *Error) Unwrap() error { return e.cause }

// WithDetails attaches structured details, such as the seat ids the database
// reported as unavailable. Returns e for chaining.
func (e *Error) WithDetails(details map[string]any) *Error {
	e.Details = details
	return e
}

// WithCause attaches a server-side-only cause.
func (e *Error) WithCause(err error) *Error {
	e.cause = err
	return e
}

// New builds an API error.
func New(status int, code Code, message string) *Error {
	return &Error{Status: status, Code: code, Message: message}
}

// Constructors for the codes used across the service. Keeping them named stops
// a handler inventing its own status for a common failure.

// BadRequest builds a 400.
func BadRequest(msg string) *Error { return New(http.StatusBadRequest, CodeBadRequest, msg) }

// Unauthorized builds a 401. The message is deliberately generic: login must not
// reveal whether an email exists.
func Unauthorized(msg string) *Error {
	return New(http.StatusUnauthorized, CodeUnauthorized, msg)
}

// Forbidden builds a 403.
func Forbidden(msg string) *Error { return New(http.StatusForbidden, CodeForbidden, msg) }

// NotFound builds a 404. The same 404 is returned for "does not exist" and for
// "exists but is not yours", so booking ids cannot be probed.
func NotFound(msg string) *Error { return New(http.StatusNotFound, CodeNotFound, msg) }

// Conflict builds a 409 with a caller-supplied code.
func Conflict(code Code, msg string) *Error { return New(http.StatusConflict, code, msg) }

// Internal builds a 500. The cause is logged, never rendered.
func Internal(cause error) *Error {
	return (&Error{
		Status:  http.StatusInternalServerError,
		Code:    CodeInternal,
		Message: "Something went wrong. Please try again.",
	}).WithCause(cause)
}

// From normalises any error into an *Error.
func From(err error) *Error {
	if err == nil {
		return nil
	}
	var apiErr *Error
	if errors.As(err, &apiErr) {
		return apiErr
	}
	return MapDatabaseError(err)
}

// MySQL error numbers we act on. The rest collapse to a generic 500 so an
// unexpected server error never leaks its text.
const (
	errAccessDenied          = 1142 // SELECT command denied
	errAccessDeniedNoPriv    = 1044
	errDBAccessDenied        = 1045 // access denied for user (bad DSN or password)
	errSpecificAccessDenied  = 1227
	errOperationDenied       = 1370
	errAuthPluginCannotLoad  = 1698
	errDuplicateEntry        = 1062
	errForeignKeyChild       = 1451 // row is referenced by another
	errForeignKeyParent      = 1452 // referenced row does not exist
	errDeadlock              = 1213
	errLockWaitTimeout       = 1205
	errCheckConstraint       = 3819
	errSignalException       = 1644 // SIGNAL SQLSTATE '45000'
	errNoSuchTable           = 1146
	errBadNullError          = 1048
	errDataTooLong           = 1406
	errUnknownSystemVariable = 1193
)

// signalState is the SQLSTATE MySQL reports for a SIGNAL raised by a trigger or
// a DEFINER procedure.
const signalState = "45000"

// MapDatabaseError converts a driver, MySQL or context error into an API error.
func MapDatabaseError(err error) *Error {
	if err == nil {
		return nil
	}

	// Context errors. A cancelled request is the client going away; 499 is not
	// an IANA status but it is the de-facto convention and it stops a cancelled
	// SSE reconnect from being logged as a server fault.
	if errors.Is(err, context.Canceled) {
		return &Error{Status: 499, Code: CodeBadRequest, Message: "Request cancelled by the client."}
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return (&Error{
			Status:  http.StatusServiceUnavailable,
			Code:    CodeTimeout,
			Message: "The database took too long to answer. Please try again.",
		}).WithCause(err)
	}

	// sql.ErrNoRows is how the repository reports "not yours" as well as "not
	// there", so it must become a plain 404 with no detail.
	if errors.Is(err, sql.ErrNoRows) {
		return NotFound("Not found.")
	}

	var myErr *mysql.MySQLError
	if errors.As(err, &myErr) {
		return mapMySQLError(myErr)
	}

	return Internal(err)
}

func mapMySQLError(myErr *mysql.MySQLError) *Error {
	switch myErr.Number {
	case errAccessDenied, errAccessDeniedNoPriv, errDBAccessDenied, errSpecificAccessDenied,
		errOperationDenied, errAuthPluginCannotLoad:
		// Least privilege working as designed. The raw text would name the
		// table and the statement, so only the server log gets it.
		return (&Error{
			Status:  http.StatusForbidden,
			Code:    CodeForbidden,
			Message: "Your account is not allowed to perform this action.",
		}).WithCause(myErr)

	case errDuplicateEntry:
		return (&Error{
			Status:  http.StatusConflict,
			Code:    CodeDuplicate,
			Message: "That record already exists.",
		}).WithCause(myErr)

	case errDeadlock, errLockWaitTimeout:
		// 1213 and 1205 are the two retryable concurrency outcomes. The client
		// may safely repeat a lock request; the handler retries once internally
		// before surfacing this.
		return (&Error{
			Status:  http.StatusServiceUnavailable,
			Code:    CodeRetry,
			Message: "Those seats are busy right now. Please try again.",
		}).WithCause(myErr)

	case errCheckConstraint, errDataTooLong, errBadNullError:
		return (&Error{
			Status:  http.StatusBadRequest,
			Code:    CodeInvalidValue,
			Message: "Some values were rejected by a database constraint.",
		}).WithCause(myErr)

	case errForeignKeyChild, errForeignKeyParent:
		// An id in the request pointed at a row that does not exist, or at one that
		// is still in use. Both are the caller's input being wrong, not a server
		// fault, and neither message may name the constraint that produced it.
		return (&Error{
			Status:  http.StatusConflict,
			Code:    CodeInvalidValue,
			Message: "That selection is not available.",
		}).WithCause(myErr)

	case errSignalException:
		return mapSignal(myErr.Message)

	case errNoSuchTable, errUnknownSystemVariable:
		// A missing table means migrations did not run. That is an operator
		// problem, not a client problem, and the detail must not be published.
		return Internal(myErr)
	}

	return Internal(myErr)
}

// seatFailurePattern matches the ids a procedure includes when it signals that
// it could not lock every requested seat. sp_lock_seats names them, and the API
// echoes them back as details.seat_ids so the UI can highlight the exact cells
// instead of saying "try again".
var seatFailurePattern = regexp.MustCompile(`(?i)seats?\s+(?:not\s+available|unavailable)[^0-9]*([0-9][0-9,\s]*)`)

// mapSignal turns a SIGNAL SQLSTATE '45000' into an API error.
//
// The procedures use distinct MESSAGE_TEXT values per rule so each one can be
// mapped to its own status. The MySQL text itself is never returned: only the
// message chosen here.
func mapSignal(message string) *Error {
	lower := strings.ToLower(message)

	apiErr := &Error{
		// Unrecognised business signals are generic conflicts, never echoing the
		// procedure's own wording (see fixed decision 8 and the whitelist above).
		Status:  http.StatusConflict,
		Code:    CodeConflict,
		Message: "The database rejected this request.",
	}

	switch {
	// Checked first: every signal from sp_add_food_to_booking also contains a
	// needle belonging to the seat or lock cases below ("not available",
	// "pending booking"), and those would report a menu problem as a seat problem.
	case containsAny(lower, "food"):
		apiErr.Status = http.StatusConflict
		apiErr.Code = CodeConflict
		switch {
		case strings.Contains(lower, "quantity"):
			apiErr.Status = http.StatusBadRequest
			apiErr.Message = "Food quantity must be between 1 and 10."
		case strings.Contains(lower, "pending"):
			apiErr.Message = "Food can only be added while your booking is still pending."
		default:
			apiErr.Message = "That item is not on the menu."
		}

	case containsAny(lower, "more than 10", "seat limit", "cannot have more than"):
		apiErr.Status = http.StatusBadRequest
		apiErr.Code = CodeSeatLimit
		apiErr.Message = "A booking cannot contain more than 10 seats."

	case containsAny(lower, "not available", "no longer available", "already locked", "just taken", "seat taken"):
		apiErr.Status = http.StatusConflict
		apiErr.Code = CodeSeatUnavailable
		apiErr.Message = "One or more of those seats were just taken."
		if ids := parseSeatIDs(message); len(ids) > 0 {
			apiErr.Details = map[string]any{"seat_ids": ids}
		}

	case containsAny(lower, "lock has expired", "expired", "no longer holds"):
		apiErr.Status = http.StatusConflict
		apiErr.Code = CodeLockExpired
		apiErr.Message = "Your hold on those seats expired. Please pick again."

	case containsAny(lower, "coupon"):
		apiErr.Status = http.StatusBadRequest
		apiErr.Code = CodeCouponInvalid
		apiErr.Message = "That coupon cannot be applied to this booking."

	case containsAny(lower, "pending booking"):
		apiErr.Status = http.StatusConflict
		apiErr.Code = CodeConflict
		apiErr.Message = "You already have a booking in progress for this show."

	case containsAny(lower, "overlap"):
		apiErr.Status = http.StatusConflict
		apiErr.Code = CodeConflict
		apiErr.Message = "That show overlaps another show on the same screen."

	case containsAny(lower, "append-only", "audit_log"):
		apiErr.Status = http.StatusForbidden
		apiErr.Code = CodeForbidden
		apiErr.Message = "History cannot be modified."

	case containsAny(lower, "requires a confirmed booking"):
		apiErr.Status = http.StatusForbidden
		apiErr.Code = CodeForbidden
		apiErr.Message = "Review requires a confirmed booking for this movie."

	case containsAny(lower, "not permitted"):
		apiErr.Status = http.StatusForbidden
		apiErr.Code = CodeForbidden
		apiErr.Message = "You are not allowed to do that."

	case containsAny(lower, "booking not found", "user not found"):
		// "Not there" and "not yours" must be indistinguishable, so this is a
		// plain 404 that names neither the row nor its owner.
		apiErr.Status = http.StatusNotFound
		apiErr.Code = CodeNotFound
		apiErr.Message = "Not found."

	case containsAny(lower, "show not found", "no such show", "not cancelled"):
		apiErr.Status = http.StatusConflict
		apiErr.Code = CodeConflict
		apiErr.Message = "That show is not available for this action."

	case containsAny(lower, "still available"):
		// sp_join_waitlist refuses a tier that still has free seats. Queueing for
		// seats that exist is a UI mistake, so this is a conflict with a message
		// that says what to do instead rather than a seat-unavailable error.
		apiErr.Status = http.StatusConflict
		apiErr.Code = CodeConflict
		apiErr.Message = "Those seats are still available. Book them instead."
	}

	// The signal text is attached as a cause for the log, never to the body.
	return apiErr.WithCause(errors.New(message))
}

func containsAny(haystack string, needles ...string) bool {
	for _, needle := range needles {
		if strings.Contains(haystack, needle) {
			return true
		}
	}
	return false
}

// parseSeatIDs extracts the seat ids a procedure listed in its SIGNAL message.
func parseSeatIDs(message string) []int64 {
	match := seatFailurePattern.FindStringSubmatch(message)
	if len(match) < 2 {
		return nil
	}
	fields := strings.FieldsFunc(match[1], func(r rune) bool {
		return r == ',' || r == ' '
	})
	ids := make([]int64, 0, len(fields))
	for _, field := range fields {
		field = strings.TrimSpace(field)
		if field == "" {
			continue
		}
		id, err := strconv.ParseInt(field, 10, 64)
		if err != nil || id <= 0 {
			continue
		}
		ids = append(ids, id)
	}
	return ids
}

// JSON renders the error as the API's single error shape.
func (e *Error) JSON(requestID string) models.APIError {
	body := models.APIError{
		Error:     e.Message,
		Code:      string(e.Code),
		Details:   e.Details,
		RequestID: requestID,
	}
	return body
}
