package handlers

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/grabmyseat/backend/internal/sqllog"
)

type LoyaltyEntry struct {
	EntryID   int64     `json:"entry_id" db:"entry_id"`
	BookingID *int64    `json:"booking_id,omitempty" db:"booking_id"`
	Points    int       `json:"points" db:"points"`
	Reason    string    `json:"reason" db:"reason"`
	CreatedAt time.Time `json:"created_at" db:"created_at"`
}

// GetLoyalty returns the caller's total points balance and recent transaction ledger entries.
func (h *Handler) GetLoyalty(c *gin.Context) {
	userID, err := UserID(c)
	if err != nil {
		h.fail(c, err)
		return
	}

	ctx, cancel := timeoutContext(c, h.cfg.QueryTimeout)
	defer cancel()

	start := time.Now()
	var balance int = 0
	row := h.pools.CustomerPool().QueryRowContext(ctx,
		"SELECT COALESCE(SUM(points), 0) FROM loyalty_ledger WHERE user_id = ?",
		userID,
	)
	_ = row.Scan(&balance)
	dur := float64(time.Since(start).Milliseconds())
	sqllog.Record("/api/loyalty", "SELECT COALESCE(SUM(points), 0) FROM loyalty_ledger WHERE user_id = ?", dur, userID)

	// Fetch recent history
	start = time.Now()
	rows, err := h.pools.CustomerPool().QueryContext(ctx,
		"SELECT entry_id, booking_id, points, reason, created_at FROM loyalty_ledger WHERE user_id = ? ORDER BY created_at DESC LIMIT 20",
		userID,
	)
	entries := make([]LoyaltyEntry, 0)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var e LoyaltyEntry
			if err := rows.Scan(&e.EntryID, &e.BookingID, &e.Points, &e.Reason, &e.CreatedAt); err == nil {
				entries = append(entries, e)
			}
		}
	}
	dur = float64(time.Since(start).Milliseconds())
	sqllog.Record("/api/loyalty", "SELECT entry_id, booking_id, points, reason, created_at FROM loyalty_ledger WHERE user_id = ? ORDER BY created_at DESC LIMIT 20", dur, userID)

	ok(c, http.StatusOK, gin.H{
		"user_id": userID,
		"balance": balance,
		"history": entries,
	})
}
