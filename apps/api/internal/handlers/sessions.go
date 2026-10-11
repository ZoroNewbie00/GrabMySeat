package handlers

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/grabmyseat/backend/internal/dberr"
	"github.com/grabmyseat/backend/internal/sqllog"
)

type SessionItem struct {
	FamilyID  string     `json:"family_id" db:"family_id"`
	UserAgent *string    `json:"user_agent" db:"user_agent"`
	IPHash    *string    `json:"ip_hash" db:"ip_hash"`
	CreatedAt time.Time  `json:"created_at" db:"created_at"`
	LastUsed  *time.Time `json:"last_used" db:"used_at"`
	IsCurrent bool       `json:"is_current"`
}

// ListSessions returns the authenticated user's active login sessions/devices (Idea 11).
func (h *Handler) ListSessions(c *gin.Context) {
	userID, err := UserID(c)
	if err != nil {
		h.fail(c, err)
		return
	}

	ctx, cancel := timeoutContext(c, h.cfg.QueryTimeout)
	defer cancel()

	query := `
		SELECT family_id, user_agent, ip_hash, created_at, used_at
		  FROM refresh_tokens
		 WHERE user_id = ? AND revoked = 0 AND expires_at > NOW()
		 ORDER BY created_at DESC
		 LIMIT 20`

	start := time.Now()
	rows, err := h.pools.CustomerPool().QueryContext(ctx, query, userID)
	dur := float64(time.Since(start).Milliseconds())
	sqllog.Record("/api/auth/sessions", query, dur, userID)

	sessions := make([]SessionItem, 0)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var s SessionItem
			if err := rows.Scan(&s.FamilyID, &s.UserAgent, &s.IPHash, &s.CreatedAt, &s.LastUsed); err == nil {
				sessions = append(sessions, s)
			}
		}
	}

	ok(c, http.StatusOK, gin.H{
		"user_id":  userID,
		"sessions": sessions,
	})
}

// RevokeSession terminates a specific session family (Idea 11).
func (h *Handler) RevokeSession(c *gin.Context) {
	familyID := c.Param("familyID")
	if familyID == "" {
		h.fail(c, dberr.BadRequest("Invalid session family id."))
		return
	}

	ctx, cancel := timeoutContext(c, h.cfg.QueryTimeout)
	defer cancel()

	start := time.Now()
	_, err := h.pools.CustomerPool().ExecContext(ctx, "CALL sp_revoke_refresh_token_family(?)", familyID)
	dur := float64(time.Since(start).Milliseconds())
	sqllog.Record("/api/auth/sessions/:familyID", "CALL sp_revoke_refresh_token_family(?)", dur, familyID)

	if err != nil {
		h.fail(c, dberr.From(err))
		return
	}

	ok(c, http.StatusOK, gin.H{
		"status":    "revoked",
		"family_id": familyID,
	})
}

// RevokeAllSessions signs the user out of all devices ("Log out everywhere").
func (h *Handler) RevokeAllSessions(c *gin.Context) {
	userID, err := UserID(c)
	if err != nil {
		h.fail(c, err)
		return
	}

	ctx, cancel := timeoutContext(c, h.cfg.QueryTimeout)
	defer cancel()

	start := time.Now()
	_, err = h.pools.CustomerPool().ExecContext(ctx, "UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?", userID)
	dur := float64(time.Since(start).Milliseconds())
	sqllog.Record("/api/auth/sessions", "UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?", dur, userID)

	if err != nil {
		h.fail(c, dberr.From(err))
		return
	}

	ok(c, http.StatusOK, gin.H{
		"status":  "revoked_all",
		"message": "All active device sessions have been revoked.",
	})
}
