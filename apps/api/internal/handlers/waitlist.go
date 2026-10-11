package handlers

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/grabmyseat/backend/internal/models"
)

// JoinWaitlist is POST /api/shows/:id/waitlist.
//
// There is no read-then-write here: sp_join_waitlist checks that the show is
// on sale and that the tier really is sold out inside the same statement that
// inserts, so two callers racing on a free show cannot both be told they are
// queued. A show with seats left is a conflict, not a queue position.
func (h *Handler) JoinWaitlist(c *gin.Context) {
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

	var body models.JoinWaitlistRequest
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	waitlistID, err := repo.JoinWaitlist(ctx, userID, showID, body.TierID, body.SeatsWanted)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusCreated, map[string]any{"waitlist_id": waitlistID})
}

// MyWaitlist is GET /api/waitlist.
//
// The user id comes from the token and never from the query string, so a
// caller cannot ask for somebody else's queue positions by editing a URL.
func (h *Handler) MyWaitlist(c *gin.Context) {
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

	entries, err := repo.MyWaitlist(ctx, userID)
	if err != nil {
		h.fail(c, err)
		return
	}
	if entries == nil {
		entries = []models.WaitlistEntry{}
	}
	ok(c, http.StatusOK, map[string]any{"waitlist": entries})
}

// LeaveWaitlist is DELETE /api/waitlist/:id.
//
// removed = 0 from the procedure covers an unknown id and an id that belongs
// to somebody else. Both are reported as the same 404: an id probe must not be
// able to distinguish "never existed" from "not yours".
func (h *Handler) LeaveWaitlist(c *gin.Context) {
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
	waitlistID, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}

	if err := repo.LeaveWaitlist(ctx, userID, waitlistID); err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"removed": true})
}
