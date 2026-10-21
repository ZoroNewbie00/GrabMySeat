package handlers

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/grabmyseat/backend/internal/dberr"
	"github.com/grabmyseat/backend/internal/models"
	"github.com/grabmyseat/backend/internal/repository"
	"github.com/grabmyseat/backend/internal/sse"
)

// IdempotencyHeader is the client-supplied key that makes a double click harmless.
const IdempotencyHeader = "Idempotency-Key"

type cancelRequest struct {
	Reason string `json:"reason" binding:"omitempty,max=200"`
}

// ConfirmBooking is POST /api/bookings/:id/confirm.
//
// Two things are worth reading closely.
//
// First, the price. The request body may carry a coupon code and a payment method
// and nothing else. The total paid comes from bookings.total_amount minus the
// discount sp_confirm_booking decided on, both read from the database inside the
// transaction.
//
// Second, idempotency. A customer who taps Pay twice, or whose request is retried
// by a flaky network, must not create two bookings or two payments. The client
// sends an Idempotency-Key; the first request claims the row and stores its
// response, and a repeat with the same key replays that stored response byte for
// byte instead of acting again.
func (h *Handler) ConfirmBooking(c *gin.Context) {
	ctx := c.Request.Context()

	userID, err := UserID(c)
	if err != nil {
		h.fail(c, err)
		return
	}
	repo, err := h.customerRepo(ctx)
	if err != nil {
		h.fail(c, err)
		return
	}
	bookingID, err := pathID(c, "bookingID")
	if err != nil {
		h.fail(c, err)
		return
	}

	var body models.ConfirmRequest
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	key := c.GetHeader(IdempotencyHeader)
	endpoint := "POST /api/bookings/confirm"

	// Replay first: if this key already produced a response, that response is the
	// answer and nothing is executed.
	if key != "" {
		fingerprint := requestFingerprint(body)
		status, stored, storedHash, err := repo.StoredIdempotentResponse(ctx, userID, endpoint, key)
		switch {
		case err != nil && !errors.Is(err, sql.ErrNoRows):
			h.log.Error("read idempotency record", "error", err)
		case status > 0 && storedHash != "" && storedHash != fingerprint:
			// The same key with a different body is a client bug, not a retry. The
			// stored response belongs to another request and replaying it would
			// report a payment the caller never made.
			h.fail(c, dberr.Conflict(dberr.CodeDuplicate,
				"This Idempotency-Key was already used for a different request."))
			return
		case status > 0:
			// The header has to be set before the body: gin writes the status line on
			// the first write, and a header added after that never reaches the wire.
			c.Header("Idempotent-Replay", "true")
			c.Header("Cache-Control", "no-store")
			c.Data(status, "application/json; charset=utf-8", stored)
			return
		}
		if err := repo.ClaimIdempotencyKey(ctx, userID, endpoint, key, fingerprint); err != nil {
			// 1062 means the key is in use by a request that is still running, or
			// was completed a moment ago. Either way the answer is "already done".
			h.fail(c, dberr.Conflict(dberr.CodeDuplicate, "This payment was already submitted."))
			return
		}
	}

	var confirmed models.ConfirmResponse
	err = repository.WithRetry(ctx, func(ctx context.Context) error {
		return repository.InTx(ctx, repo.Pool(), repo.Stmts(),
			func(ctx context.Context, stmts *repository.Statements) error {
				result, err := repo.ConfirmBooking(ctx, stmts, userID, bookingID, body.CouponCode, body.Method)
				if err != nil {
					return err
				}
				confirmed = result
				return nil
			})
	})
	if err != nil {
		h.releaseIdempotencyKey(ctx, repo, userID, endpoint, key)
		h.fail(c, err)
		return
	}

	// A coupon that could not be applied is reported inside a 200: the procedure
	// applies it under a SAVEPOINT, so the seats really are still held and the
	// customer can retry with a different code. Failing the whole request would
	// take their seats away over a voucher.
	status := http.StatusOK
	payload, err := json.Marshal(confirmed)
	if err != nil {
		h.releaseIdempotencyKey(ctx, repo, userID, endpoint, key)
		h.fail(c, dberr.Internal(err))
		return
	}
	if key != "" {
		if err := repo.CompleteIdempotencyKey(ctx, userID, endpoint, key, status, payload); err != nil {
			h.log.Error("store idempotent response", "error", err)
		}
	}

	if confirmed.Status == "CONFIRMED" {
		// Credit loyalty points: 1 pt per ₹10 spent
		paidFloat := float64(confirmed.TotalPaid.Paise()) / 100.0
		if paidFloat > 0 {
			_, err := h.pools.CustomerPool().ExecContext(ctx,
				"CALL sp_earn_loyalty_points(?, ?, ?)",
				userID, bookingID, paidFloat,
			)
			if err != nil {
				h.log.Error("failed to credit loyalty points with customer pool, trying admin pool", "error", err, "user_id", userID, "booking_id", bookingID)
				if _, adminErr := h.pools.AdminPool().ExecContext(ctx,
					"CALL sp_earn_loyalty_points(?, ?, ?)",
					userID, bookingID, paidFloat,
				); adminErr != nil {
					h.log.Error("failed to credit loyalty points with admin pool as well", "error", adminErr, "user_id", userID, "booking_id", bookingID)
				}
			}
		}

		if showID := bookingShowID(ctx, repo, userID, bookingID); showID > 0 {
			h.hub.Publish(showID, sse.EventSeatUpdate, models.SeatUpdateEvent{
				ShowID:     showID,
				Reason:     "booked",
				ServerTime: time.Now().UTC(),
			})
		}
	}

	c.Header("Cache-Control", "no-store")
	c.Data(status, "application/json; charset=utf-8", payload)
}

// CancelBooking is POST /api/bookings/:id/cancel.
//
// The refund is not computed here. fn_refund_amount applies the time-based band
// inside the database, and the handler reports whatever band the procedure chose.
func (h *Handler) CancelBooking(c *gin.Context) {
	ctx := c.Request.Context()

	userID, err := UserID(c)
	if err != nil {
		h.fail(c, err)
		return
	}
	repo, err := h.customerRepo(ctx)
	if err != nil {
		h.fail(c, err)
		return
	}
	bookingID, err := pathID(c, "bookingID")
	if err != nil {
		h.fail(c, err)
		return
	}

	var body cancelRequest
	if c.Request.ContentLength > 0 {
		if err := decode(c, &body); err != nil {
			h.fail(c, err)
			return
		}
	}

	detail, err := repo.BookingForUser(ctx, userID, bookingID)
	if err != nil {
		h.fail(c, err)
		return
	}

	result, err := repo.CancelBooking(ctx, userID, bookingID, body.Reason)
	if err != nil {
		h.fail(c, err)
		return
	}

	// Reverse loyalty points for cancelled booking
	if _, err := h.pools.CustomerPool().ExecContext(ctx, "CALL sp_reverse_loyalty_points(?)", bookingID); err != nil {
		_, _ = h.pools.AdminPool().ExecContext(ctx, "CALL sp_reverse_loyalty_points(?)", bookingID)
	}

	h.hub.Publish(detail.ShowID, sse.EventSeatUpdate, models.SeatUpdateEvent{
		ShowID:     detail.ShowID,
		Reason:     "cancel",
		ServerTime: time.Now().UTC(),
	})
	ok(c, http.StatusOK, result)
}

// RefundPreview is GET /api/bookings/:id/refund-preview.
//
// fn_refund_amount is a plain function over a booking id, which would happily
// compute a refund for somebody else's booking. The statement therefore re-checks
// ownership in the same SELECT, so the preview and the cancellation agree.
func (h *Handler) RefundPreview(c *gin.Context) {
	ctx := c.Request.Context()

	userID, err := UserID(c)
	if err != nil {
		h.fail(c, err)
		return
	}
	repo, err := h.customerRepo(ctx)
	if err != nil {
		h.fail(c, err)
		return
	}
	bookingID, err := pathID(c, "bookingID")
	if err != nil {
		h.fail(c, err)
		return
	}

	refund, err := repo.RefundPreview(ctx, userID, bookingID)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"booking_id": bookingID, "refund_amount": refund})
}

// AddFood is POST /api/bookings/:id/food.
//
// The body names an item and a quantity, never a price: unit price comes from
// food_items inside sp_add_food_to_booking and is snapshotted into
// booking_food, so a menu change cannot rewrite a booking in progress. The
// procedure also re-checks that the booking is the caller's and still PENDING,
// which is why there is no read-then-write here.
//
// quantity 1 means insert-or-set; quantity 0 is not accepted (see the body
// binding) because removing a line is a different intent that belongs to its
// own request, and the CHECK on quantity already forbids 0.
func (h *Handler) AddFood(c *gin.Context) {
	ctx := c.Request.Context()

	userID, err := UserID(c)
	if err != nil {
		h.fail(c, err)
		return
	}
	repo, err := h.customerRepo(ctx)
	if err != nil {
		h.fail(c, err)
		return
	}
	bookingID, err := pathID(c, "bookingID")
	if err != nil {
		h.fail(c, err)
		return
	}

	var body models.AddFoodRequest
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	total, err := repo.AddFood(ctx, userID, bookingID, body.ItemID, body.Quantity)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"booking_id": bookingID, "total_amount": total})
}

// Bookings is GET /api/bookings.
//
// There is no user id in the path or the query string. Ownership comes from the
// token, and sp_user_bookings applies it in SQL, so a missing ?user_id= cannot
// become somebody else's history.
func (h *Handler) Bookings(c *gin.Context) {
	ctx := c.Request.Context()

	userID, err := UserID(c)
	if err != nil {
		h.fail(c, err)
		return
	}
	repo, err := h.customerRepo(ctx)
	if err != nil {
		h.fail(c, err)
		return
	}

	bookings, err := repo.UserBookings(ctx, userID)
	if err != nil {
		h.fail(c, err)
		return
	}
	if bookings == nil {
		bookings = []models.BookingSummary{}
	}
	ok(c, http.StatusOK, map[string]any{"bookings": bookings})
}

// Booking is GET /api/bookings/:id.
//
// The repository binds (booking_id, user_id) in one statement, so somebody else's
// booking is sql.ErrNoRows and becomes the same 404 as a booking that never
// existed. The two are deliberately indistinguishable.
func (h *Handler) Booking(c *gin.Context) {
	ctx := c.Request.Context()

	userID, err := UserID(c)
	if err != nil {
		h.fail(c, err)
		return
	}
	repo, err := h.customerRepo(ctx)
	if err != nil {
		h.fail(c, err)
		return
	}
	bookingID, err := pathID(c, "bookingID")
	if err != nil {
		h.fail(c, err)
		return
	}

	detail, err := repo.BookingForUser(ctx, userID, bookingID)
	if err != nil {
		h.fail(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	ok(c, http.StatusOK, detail)
}

// releaseIdempotencyKey lets a failed action be retried with the same key.
//
// Without this, a transient database error would burn the key and the customer's
// only recourse would be a new key, which is a worse story than simply retrying.
func (h *Handler) releaseIdempotencyKey(ctx context.Context, repo *repository.CustomerRepo, userID int64, endpoint, key string) {
	if key == "" {
		return
	}
	if err := repo.ReleaseIdempotencyKey(ctx, userID, endpoint, key); err != nil {
		h.log.Error("release idempotency key", "error", err)
	}
}

// requestFingerprint hashes the parts of a request that must not differ between
// two uses of one idempotency key.
//
// Reusing a key with a different payload is a client bug; detecting it here turns
// a silently ignored request into a visible conflict.
func requestFingerprint(body models.ConfirmRequest) string {
	sum := sha256.Sum256([]byte(body.Method + "|" + body.CouponCode))
	return hex.EncodeToString(sum[:])
}

// bookingShowID looks up a booking's show so an SSE event can be published to the
// right stream.
//
// It is only used after a successful write, and it ignores the error: if the read
// fails the booking has already changed, so failing the request would misreport
// what happened. The event is a hint; the next seat-map read is the truth.
func bookingShowID(ctx context.Context, repo *repository.CustomerRepo, userID, bookingID int64) int64 {
	detail, err := repo.BookingForUser(ctx, userID, bookingID)
	if err != nil {
		return 0
	}
	return detail.ShowID
}
