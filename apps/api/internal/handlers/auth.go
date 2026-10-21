package handlers

import (
	"errors"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/grabmyseat/backend/internal/auth"
	"github.com/grabmyseat/backend/internal/dberr"
	"github.com/grabmyseat/backend/internal/middleware"
	"github.com/grabmyseat/backend/internal/models"
)

// registerRequest is the only body POST /api/auth/register accepts.
type registerRequest struct {
	Name     string `json:"name"     binding:"required,min=2,max=80"`
	Email    string `json:"email"    binding:"required,email,max=254"`
	Password string `json:"password" binding:"required,min=10,max=72"`
	Phone    string `json:"phone"    binding:"omitempty,max=20"`
}

type loginRequest struct {
	Email    string `json:"email"    binding:"required,email,max=254"`
	Password string `json:"password" binding:"required,max=72"`
}

type tokenResponse struct {
	AccessToken string    `json:"access_token"`
	TokenType   string    `json:"token_type"`
	ExpiresAt   time.Time `json:"expires_at"`
	UserID      int64     `json:"user_id"`
	Role        string    `json:"role"`
	Name        string    `json:"name"`
	Email       string    `json:"email"`
}

// Register creates a customer account.
//
// The role is not in the request. sp_register_user hard-codes CUSTOMER, so even a
// body that somehow carried "role":"ADMIN" could not create one -- the request
// struct does not have the field, and the procedure would ignore it.
func (h *Handler) Register(c *gin.Context) {
	var body registerRequest
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	hash, err := auth.HashPassword(body.Password, body.Email)
	if err != nil {
		h.fail(c, err)
		return
	}

	// The customer pool, deliberately: customer_role has no SELECT on users, so
	// registration has to go through the DEFINER procedure.
	userID, err := h.customer.RegisterUser(c.Request.Context(), body.Name, body.Email, hash, body.Phone)
	if err != nil {
		// A duplicate email is MySQL 1062, which dberr turns into 409. The
		// handler does not need to know that.
		h.fail(c, err)
		return
	}

	access, expiresAt, err := h.auth.IssueWithProfile(userID, models.RoleCustomer, body.Name, body.Email)
	if err != nil {
		h.fail(c, dberr.Internal(err))
		return
	}

	ok(c, http.StatusCreated, tokenResponse{
		AccessToken: access,
		TokenType:   "Bearer",
		ExpiresAt:   expiresAt,
		UserID:      userID,
		Role:        string(models.RoleCustomer),
		Name:        body.Name,
		Email:       body.Email,
	})
}

// Login exchanges credentials for an access token and a refresh cookie.
//
// Two properties are enforced here and both are worth stating, because login is
// where they are easiest to get wrong:
//
//  1. A wrong password and an unknown email produce the same status, the same code
//     and the same message. The message does not say which one it was.
//  2. The bcrypt work is done in both cases, against a real cost-12 hash when the
//     user is missing. Skipping it would turn response time into an account
//     enumeration oracle even though the status codes match.
func (h *Handler) Login(c *gin.Context) {
	var body loginRequest
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	ctx := c.Request.Context()
	user, err := h.customer.UserForLogin(ctx, body.Email)
	if err != nil {
		if errors.Is(err, errNoRowsSentinel) {
			// Same work, same time, same answer as a wrong password.
			_ = auth.VerifyPassword(auth.DummyHash(), body.Password)
			h.recordLoginAttempt(c, body.Email, false)
			h.fail(c, dberr.Unauthorized("Email or password is incorrect."))
			return
		}
		h.fail(c, err)
		return
	}

	if err := auth.VerifyPassword(user.PasswordHash, body.Password); err != nil {
		h.recordLoginAttempt(c, body.Email, false)
		h.fail(c, dberr.Unauthorized("Email or password is incorrect."))
		return
	}

	access, expiresAt, err := h.auth.IssueWithProfile(user.UserID, user.Role, user.Name, user.Email)
	if err != nil {
		h.fail(c, dberr.Internal(err))
		return
	}

	token, hash, err := auth.NewRefreshToken()
	if err != nil {
		h.fail(c, dberr.Internal(err))
		return
	}
	familyID := auth.NewRefreshFamily()
	if err := h.customer.StoreRefreshToken(ctx, user.UserID, hash, time.Now().Add(h.cfg.JWT.RefreshTTL), familyID); err != nil {
		h.fail(c, err)
		return
	}

	h.recordLoginAttempt(c, body.Email, true)
	h.setRefreshCookie(c, token)
	ok(c, http.StatusOK, tokenResponse{
		AccessToken: access,
		TokenType:   "Bearer",
		ExpiresAt:   expiresAt,
		UserID:      user.UserID,
		Role:        string(user.Role),
		Name:        user.Name,
		Email:       user.Email,
	})
}

// Refresh rotates a refresh token.
//
// Rotation means the presented token is revoked and a new one is issued, so a
// stolen token is usable at most once. Presenting an already-used token means it
// was replayed, and the entire family is revoked -- the standard reuse-detection
// answer, and the reason a copied refresh token is not a lasting credential.
func (h *Handler) Refresh(c *gin.Context) {
	token, err := c.Cookie(h.cfg.JWT.CookieName)
	if err != nil || token == "" {
		h.fail(c, dberr.Unauthorized("No session to refresh."))
		return
	}

	ctx := c.Request.Context()
	hash := auth.HashToken(token)
	record, err := h.customer.RefreshTokenByHash(ctx, hash)
	if err != nil {
		h.fail(c, dberr.Unauthorized("Your session is invalid or has expired."))
		return
	}

	if record.UsedAt.Valid {
		// Replay. The token was already spent, so assume it leaked and burn the
		// whole family rather than just this one token.
		if err := h.customer.RevokeRefreshTokenFamily(ctx, record.FamilyID); err != nil {
			h.log.Error("revoke refresh family", "error", err, "family", record.FamilyID)
		}
		if err := h.customer.RecordSecurityEvent(ctx, record.UserID, "REFRESH_REPLAY", "Refresh token replay detected; family revoked", auth.HashToken(c.ClientIP())); err != nil {
			h.log.Error("record security event", "error", err)
		}
		h.clearRefreshCookie(c)
		h.fail(c, dberr.Unauthorized("Your session is invalid or has expired."))
		return
	}
	if time.Now().After(record.ExpiresAt) {
		h.clearRefreshCookie(c)
		h.fail(c, dberr.Unauthorized("Your session is invalid or has expired."))
		return
	}

	if err := h.customer.RevokeRefreshToken(ctx, hash); err != nil {
		h.fail(c, err)
		return
	}

	access, expiresAt, err := h.auth.Issue(record.UserID, record.Role)
	if err != nil {
		h.fail(c, dberr.Internal(err))
		return
	}

	next, nextHash, err := auth.NewRefreshToken()
	if err != nil {
		h.fail(c, dberr.Internal(err))
		return
	}
	if err := h.customer.StoreRefreshToken(ctx, record.UserID, nextHash, time.Now().Add(h.cfg.JWT.RefreshTTL), record.FamilyID); err != nil {
		h.fail(c, err)
		return
	}

	h.setRefreshCookie(c, next)
	ok(c, http.StatusOK, tokenResponse{
		AccessToken: access,
		TokenType:   "Bearer",
		ExpiresAt:   expiresAt,
		UserID:      record.UserID,
		Role:        string(record.Role),
	})
}

// Logout revokes the presented refresh token.
//
// It answers 204 whether or not the token existed. A logout that reported "no such
// session" would let a prober learn which cookie values are live.
func (h *Handler) Logout(c *gin.Context) {
	if token, err := c.Cookie(h.cfg.JWT.CookieName); err == nil && token != "" {
		if err := h.customer.RevokeRefreshToken(c.Request.Context(), auth.HashToken(token)); err != nil {
			h.log.Error("revoke refresh token", "error", err)
		}
	}
	h.clearRefreshCookie(c)
	c.Status(http.StatusNoContent)
}

// Me returns the caller's own profile.
//
// It reads the user id from the verified token only, so there is no id in the URL
// to tamper with and no way to ask for somebody else's profile.
func (h *Handler) Me(c *gin.Context) {
	principal, err := auth.MustPrincipal(c)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{
		"user_id": principal.UserID,
		"email":   principal.Email,
		"name":    principal.Name,
		"role":    principal.Role,
		"expires": principal.ExpiresAt,
	})
}

func (h *Handler) setRefreshCookie(c *gin.Context, token string) {
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(
		h.cfg.JWT.CookieName,
		token,
		int(h.cfg.JWT.RefreshTTL.Seconds()),
		h.cfg.JWT.CookiePath,
		"", // host-only: the browser sends it only to this host
		h.cfg.JWT.CookieSecure,
		true, // HttpOnly: no JavaScript can read it, so XSS cannot steal it
	)
}

func (h *Handler) clearRefreshCookie(c *gin.Context) {
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(h.cfg.JWT.CookieName, "", -1, h.cfg.JWT.CookiePath, "", h.cfg.JWT.CookieSecure, true)
}

// recordLoginAttempt writes one brute-force evidence row per login attempt.
// Best effort: an audit write that fails must not turn a login response into a
// 500, so the error is logged instead of returned. The IP leaves the process
// only as a SHA-256 hash.
func (h *Handler) recordLoginAttempt(c *gin.Context, email string, success bool) {
	if err := h.customer.RecordLoginAttempt(c.Request.Context(), email, auth.HashToken(c.ClientIP()), success); err != nil {
		h.log.Error("record login attempt", "error", err)
	}
}

// rateLimitLogin and friends exist so the login policy is declared in one place.
//
// The policy the project states is 5 login attempts a minute and 10 seat locks a
// minute, keyed on both the IP and the account, so neither a botnet nor a
// deliberate lock-out of one victim works on its own.
func loginLimiter(limit int, window time.Duration) gin.HandlerFunc {
	return middleware.RateLimit(limit, window, "login", middleware.IPAndEmailKey("email"))
}
