package handlers

import (
	"context"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/grabmyseat/backend/internal/dberr"
	"github.com/grabmyseat/backend/internal/models"
	"github.com/grabmyseat/backend/internal/repository"
	"github.com/grabmyseat/backend/internal/sse"
)

type lockRequest struct {
	// SeatIDs are show_seat ids from the seat map, not seat ids: a physical seat
	// exists in every show, and it is the show's copy that is locked.
	SeatIDs []int64 `json:"seat_ids" binding:"required"`
}

// LockSeats is POST /api/shows/:id/lock.
//
// The one-paragraph version of what happens here, because it is the endpoint the
// whole project is about:
//
//  1. The user id comes from the verified token. Nothing in the request can name a
//     user, so there is no user_id to tamper with.
//  2. The seat ids are handed to sp_lock_seats as a JSON array that the procedure
//     expands with JSON_TABLE. No id is ever concatenated into SQL text.
//  3. Inside the procedure the seats are locked FOR UPDATE in ascending id order.
//     That consistent order is what stops two customers locking seats A,B and B,A
//     from deadlocking each other. Availability is re-checked there, the 10-seat
//     cap is enforced by a trigger, and total_amount is computed from
//     show_seats.price, which was frozen from the seat tier when the show was
//     generated.
//  4. The amount in the response is read back out of bookings.total_amount. It is
//     the database's number, not the client's and not a recomputation in Go.
//  5. A deadlock or lock-wait timeout is retried exactly once. If the retry also
//     collides the answer is 503 with code RETRY: the seats are genuinely busy, so
//     the honest instruction is to try again rather than to pick different seats.
//     A seat that another customer actually holds is a different failure, and
//     sp_lock_seats signals that as 409 SEAT_UNAVAILABLE with the ids attached.
//
// Steps 3 and 4 are the point. Even a modified frontend cannot buy three premium
// seats for the price of one, because it never gets to name a price.
func (h *Handler) LockSeats(c *gin.Context) {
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
	showID, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}

	var body lockRequest
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}
	seatIDs, err := h.seatIDs(body.SeatIDs)
	if err != nil {
		h.fail(c, err)
		return
	}

	var locked models.LockResponse
	// The retry wraps the whole transaction rather than a statement, so the second
	// attempt is a fresh transaction rather than a continuation of a dead one.
	err = repository.WithRetry(ctx, func(ctx context.Context) error {
		return repository.InTx(ctx, repo.Pool(), repo.Stmts(),
			func(ctx context.Context, stmts *repository.Statements) error {
				result, err := repo.LockSeats(ctx, stmts, userID, showID, seatIDs)
				if err != nil {
					return err
				}
				locked = result
				return nil
			})
	})
	if err != nil {
		h.fail(c, err)
		return
	}

	// Published after the commit. An event sent from inside the transaction would
	// advertise seats that a rollback then takes back.
	h.hub.Publish(showID, sse.EventSeatUpdate, models.SeatUpdateEvent{
		ShowID:     showID,
		Changes:    locked.Changes,
		Reason:     "lock",
		ServerTime: time.Now().UTC(),
	})

	c.Header("Cache-Control", "no-store")
	ok(c, http.StatusCreated, locked)
}

// ReleaseLock is DELETE /api/holds/:bookingID.
//
// It calls sp_release_my_lock with the caller's user id, and the procedure matches
// on (booking_id, user_id), so releasing somebody else's hold is not expressible:
// the user id in the statement comes from the token, not from the URL.
func (h *Handler) ReleaseLock(c *gin.Context) {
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

	// Read the booking first so the SSE event knows which show to publish to, and
	// so an unknown or unowned booking is a 404 before anything is written.
	detail, err := repo.BookingForUser(ctx, userID, bookingID)
	if err != nil {
		h.fail(c, err)
		return
	}

	err = repository.WithRetry(ctx, func(ctx context.Context) error {
		return repository.InTx(ctx, repo.Pool(), repo.Stmts(),
			func(ctx context.Context, stmts *repository.Statements) error {
				return repo.ReleaseLock(ctx, stmts, userID, bookingID)
			})
	})
	if err != nil {
		h.fail(c, err)
		return
	}

	h.hub.Publish(detail.ShowID, sse.EventSeatUpdate, models.SeatUpdateEvent{
		ShowID:     detail.ShowID,
		Reason:     "release",
		ServerTime: time.Now().UTC(),
	})
	c.Status(http.StatusNoContent)
}

// PendingBooking resumes an in-progress checkout.
//
// There is at most one PENDING booking per user, which sp_lock_seats enforces, so
// "resume" never has to ask which of several baskets to continue.
func (h *Handler) PendingBooking(c *gin.Context) {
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

	summary, err := repo.PendingBooking(ctx, userID)
	if err != nil {
		// Nothing to resume is not a server fault; it is an ordinary empty answer.
		h.fail(c, dberr.NotFound("No booking is waiting for payment."))
		return
	}
	ok(c, http.StatusOK, summary)
}

// customerRepo resolves the repository for a customer request.
//
// PoolFor is the single role-to-pool mapping in the service, so calling it here
// makes the claim check load-bearing: an ADMIN token on a customer route is
// refused because its verified role resolves to the admin pool, rather than
// because a middleware remembered to look at it.
func (h *Handler) customerRepo(ctx context.Context) (*repository.CustomerRepo, error) {
	pool, err := h.pools.PoolFor(ctx)
	if err != nil {
		return nil, dberr.From(err)
	}
	if h.pools.IsAdminPool(pool) {
		return nil, dberr.Forbidden("This action requires a customer account.")
	}
	return h.customer, nil
}

// adminRepo is the mirror image: only an ADMIN token reaches the admin
// repository, and the repository re-checks the role itself.
func (h *Handler) adminRepo(ctx context.Context) (*repository.AdminRepo, error) {
	pool, err := h.pools.PoolFor(ctx)
	if err != nil {
		return nil, dberr.From(err)
	}
	if !h.pools.IsAdminPool(pool) {
		return nil, dberr.Forbidden("This action requires an administrator account.")
	}
	return h.admin, nil
}
