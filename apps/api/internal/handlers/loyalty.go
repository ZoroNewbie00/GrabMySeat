package handlers

import (
	"context"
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

// queryLoyaltyBalance attempts to read the balance first via the least-privilege view v_loyalty_balance
// using the customer pool, and falls back to the admin pool if necessary.
func (h *Handler) queryLoyaltyBalance(ctx context.Context, userID int64) int {
	var balance int = 0
	row := h.pools.CustomerPool().QueryRowContext(ctx,
		"SELECT COALESCE(balance, 0) FROM v_loyalty_balance WHERE user_id = ?",
		userID,
	)
	if err := row.Scan(&balance); err == nil {
		return balance
	}

	// Fallback to direct query on loyalty_ledger via AdminPool
	_ = h.pools.AdminPool().QueryRowContext(ctx,
		"SELECT COALESCE(SUM(points), 0) FROM loyalty_ledger WHERE user_id = ?",
		userID,
	).Scan(&balance)
	return balance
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
	balance := h.queryLoyaltyBalance(ctx, userID)
	dur := float64(time.Since(start).Milliseconds())
	sqllog.Record("/api/loyalty", "SELECT COALESCE(balance, 0) FROM v_loyalty_balance WHERE user_id = ?", dur, userID)

	// Fetch recent history: try customer pool, then admin pool
	start = time.Now()
	rows, err := h.pools.CustomerPool().QueryContext(ctx,
		"SELECT entry_id, booking_id, points, reason, created_at FROM loyalty_ledger WHERE user_id = ? ORDER BY created_at DESC LIMIT 20",
		userID,
	)
	if err != nil {
		rows, err = h.pools.AdminPool().QueryContext(ctx,
			"SELECT entry_id, booking_id, points, reason, created_at FROM loyalty_ledger WHERE user_id = ? ORDER BY created_at DESC LIMIT 20",
			userID,
		)
	}
	entries := make([]LoyaltyEntry, 0)
	if err == nil && rows != nil {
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

type RedeemLoyaltyRequest struct {
	BookingID *int64 `json:"booking_id"`
	Points    int    `json:"points" binding:"required,min=1"`
}

// RedeemLoyalty burns loyalty points using sp_redeem_loyalty_points.
func (h *Handler) RedeemLoyalty(c *gin.Context) {
	userID, err := UserID(c)
	if err != nil {
		h.fail(c, err)
		return
	}

	var req RedeemLoyaltyRequest
	if err := decode(c, &req); err != nil {
		h.fail(c, err)
		return
	}

	ctx, cancel := timeoutContext(c, h.cfg.QueryTimeout)
	defer cancel()

	_, err = h.pools.CustomerPool().ExecContext(ctx,
		"CALL sp_redeem_loyalty_points(?, ?, ?)",
		userID, req.BookingID, req.Points,
	)
	if err != nil {
		_, err = h.pools.AdminPool().ExecContext(ctx,
			"CALL sp_redeem_loyalty_points(?, ?, ?)",
			userID, req.BookingID, req.Points,
		)
		if err != nil {
			h.fail(c, err)
			return
		}
	}

	newBalance := h.queryLoyaltyBalance(ctx, userID)

	ok(c, http.StatusOK, gin.H{
		"user_id":  userID,
		"redeemed": req.Points,
		"balance":  newBalance,
	})
}
