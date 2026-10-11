package handlers

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/grabmyseat/backend/internal/models"
)

// Notifications is GET /api/notifications.
//
// The bell is entirely scoped by user_id inside sp_user_notifications, so there
// is no user id in the path or the query string for a caller to swap out.
func (h *Handler) Notifications(c *gin.Context) {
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

	items, err := repo.MyNotifications(ctx, userID)
	if err != nil {
		h.fail(c, err)
		return
	}
	if items == nil {
		items = []models.Notification{}
	}
	ok(c, http.StatusOK, map[string]any{"notifications": items})
}

// MarkNotificationRead is PATCH /api/notifications/:id/read.
//
// The UPDATE's WHERE clause carries user_id, so an id that does not exist and
// an id owned by somebody else both affect zero rows. One read, one round trip,
// no read-then-write for a concurrent delete to slip through, and the caller
// gets the same 404 either way.
func (h *Handler) MarkNotificationRead(c *gin.Context) {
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
	notificationID, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}

	if err := repo.MarkNotificationRead(ctx, userID, notificationID); err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"is_read": true})
}
