package handlers

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/grabmyseat/backend/internal/dberr"
	"github.com/grabmyseat/backend/internal/sqllog"
)

// SendShowReminders triggers the automated show reminder procedure (Idea 17) to notify customers of upcoming shows.
func (h *Handler) SendShowReminders(c *gin.Context) {
	ctx, cancel := timeoutContext(c, h.cfg.QueryTimeout)
	defer cancel()

	start := time.Now()
	_, err := h.pools.AdminPool().ExecContext(ctx, "CALL sp_send_show_reminders()")
	dur := float64(time.Since(start).Milliseconds())
	sqllog.Record("/api/admin/reminders/send", "CALL sp_send_show_reminders()", dur)

	if err != nil {
		h.fail(c, dberr.From(err))
		return
	}

	ok(c, http.StatusOK, gin.H{
		"status":  "success",
		"message": "Automated show reminders scanned and dispatched to upcoming ticket holders.",
	})
}
