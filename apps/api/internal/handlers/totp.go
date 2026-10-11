package handlers

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/grabmyseat/backend/internal/auth"
	"github.com/grabmyseat/backend/internal/dberr"
	"github.com/grabmyseat/backend/internal/sqllog"
	"github.com/grabmyseat/backend/internal/totp"
)

type TOTPVerifyRequest struct {
	Code   string `json:"code" binding:"required"`
	Secret string `json:"secret"`
}

// SetupTOTP generates a new TOTP secret and QR provisioning URI for Google Authenticator.
func (h *Handler) SetupTOTP(c *gin.Context) {
	userID, err := UserID(c)
	if err != nil {
		h.fail(c, err)
		return
	}

	secret, err := totp.GenerateSecret()
	if err != nil {
		h.fail(c, dberr.Internal(err))
		return
	}

	email := "user"
	if p, err := auth.MustPrincipal(c); err == nil && p.Email != "" {
		email = p.Email
	}

	uri := totp.GenerateURI(secret, email, "GrabMySeat")
	ok(c, http.StatusOK, gin.H{
		"user_id":     userID,
		"secret":      secret,
		"otpauth_uri": uri,
	})
}

// EnableTOTP verifies an initial code and marks 2FA enabled on the user account.
func (h *Handler) EnableTOTP(c *gin.Context) {
	userID, err := UserID(c)
	if err != nil {
		h.fail(c, err)
		return
	}

	var req TOTPVerifyRequest
	if err := decode(c, &req); err != nil {
		h.fail(c, err)
		return
	}

	if req.Secret == "" || !totp.VerifyCode(req.Secret, req.Code) {
		h.fail(c, dberr.BadRequest("Invalid 6-digit TOTP verification code."))
		return
	}

	ctx, cancel := timeoutContext(c, h.cfg.QueryTimeout)
	defer cancel()

	start := time.Now()
	_, err = h.pools.AdminPool().ExecContext(ctx,
		"UPDATE users SET totp_secret = ?, totp_enabled = 1 WHERE user_id = ?",
		req.Secret, userID,
	)
	dur := float64(time.Since(start).Milliseconds())
	sqllog.Record("/api/auth/totp/enable", "UPDATE users SET totp_secret = ?, totp_enabled = 1 WHERE user_id = ?", dur, "[REDACTED]", userID)

	if err != nil {
		h.fail(c, dberr.From(err))
		return
	}

	ok(c, http.StatusOK, gin.H{
		"status":  "enabled",
		"message": "Two-factor authentication (TOTP) successfully enabled.",
	})
}

// DisableTOTP turns off two-factor authentication for the caller.
func (h *Handler) DisableTOTP(c *gin.Context) {
	userID, err := UserID(c)
	if err != nil {
		h.fail(c, err)
		return
	}

	ctx, cancel := timeoutContext(c, h.cfg.QueryTimeout)
	defer cancel()

	_, _ = h.pools.AdminPool().ExecContext(ctx,
		"UPDATE users SET totp_secret = NULL, totp_enabled = 0 WHERE user_id = ?",
		userID,
	)

	ok(c, http.StatusOK, gin.H{
		"status":  "disabled",
		"message": "Two-factor authentication disabled.",
	})
}
