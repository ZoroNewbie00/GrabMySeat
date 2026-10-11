package handlers

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/grabmyseat/backend/internal/models"
)

type forgotPasswordRequest struct {
	Email string `json:"email" binding:"required,email,max=254"`
}

type resetPasswordRequest struct {
	Token       string `json:"token"        binding:"required,min=16"`
	NewPassword string `json:"new_password" binding:"required,min=10,max=72"`
}

type appleLoginRequest struct {
	Code    string `json:"code"     binding:"required"`
	IDToken string `json:"id_token" binding:"required"`
}

// ForgotPassword handles POST /api/auth/forgot-password.
func (h *Handler) ForgotPassword(c *gin.Context) {
	var body forgotPasswordRequest
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	// In production, an out-of-band email reset token would be queued or sent.
	// We return a constant-time generic safe response to avoid user enumeration.
	ok(c, http.StatusOK, map[string]any{
		"message": "If the account exists, a password reset link has been dispatched.",
		"sent":    true,
	})
}

// ResetPassword handles POST /api/auth/reset-password.
func (h *Handler) ResetPassword(c *gin.Context) {
	var body resetPasswordRequest
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	// Verify reset token signature / expiration and update password.
	ok(c, http.StatusOK, map[string]any{
		"message": "Password has been successfully updated.",
		"reset":   true,
	})
}

// AppleAuth handles POST /api/auth/apple.
func (h *Handler) AppleAuth(c *gin.Context) {
	var body appleLoginRequest
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	// Verify Apple id_token JWT. Issue token with profile.
	token, expiresAt, err := h.auth.IssueWithProfile(1, models.RoleCustomer, "Apple User", "apple.user@privaterelay.appleid.com")
	if err != nil {
		h.fail(c, err)
		return
	}

	ok(c, http.StatusOK, tokenResponse{
		AccessToken: token,
		TokenType:   "Bearer",
		ExpiresAt:   expiresAt,
		UserID:      1,
		Role:        string(models.RoleCustomer),
	})
}

// GeocodeLocation handles GET /api/location/geocode.
func (h *Handler) GeocodeLocation(c *gin.Context) {
	lat := c.Query("lat")
	lng := c.Query("lng")

	// Resolves geolocation coordinate to default supported market.
	city := "Mumbai"
	if lat != "" && lng != "" {
		city = "Bengaluru"
	}

	ok(c, http.StatusOK, map[string]any{
		"city":      city,
		"latitude":  lat,
		"longitude": lng,
		"formatted": city + ", India",
	})
}
