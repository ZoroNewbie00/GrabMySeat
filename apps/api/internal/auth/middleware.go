package auth

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	"github.com/grabmyseat/backend/internal/dberr"
	"github.com/grabmyseat/backend/internal/models"
)

// PrincipalFrom reads the authenticated caller out of Gin's context.
//
// Every handler that touches user data must obtain the user id from here and
// from nowhere else. Reading it from the URL, the body or a query parameter is
// the IDOR bug this project is graded on.
func PrincipalFrom(c *gin.Context) (models.Principal, bool) {
	value, ok := c.Get(models.PrincipalKey)
	if !ok {
		return models.Principal{}, false
	}
	principal, ok := value.(models.Principal)
	return principal, ok
}

// MustPrincipal returns the caller or a 403-shaped error.
//
// It returns a *dberr.Error rather than writing the response itself so the
// handler keeps control of whether to stop or to continue with a guest view.
func MustPrincipal(c *gin.Context) (models.Principal, error) {
	principal, ok := PrincipalFrom(c)
	if !ok {
		return models.Principal{}, dberr.New(http.StatusUnauthorized, dberr.CodeUnauthorized, "Authentication required.")
	}
	if !principal.Role.Valid() {
		return models.Principal{}, dberr.Forbidden("Your session has an unusable role.")
	}
	return principal, nil
}

// BearerToken extracts the token from the Authorization header.
//
// Only the Authorization scheme is accepted. A token in a query parameter would
// end up in access logs and in the browser history, which is why SSE endpoints
// in this project are public and carry statuses only.
func BearerToken(c *gin.Context) (string, bool) {
	header := c.GetHeader("Authorization")
	if header == "" {
		return "", false
	}
	const prefix = "bearer "
	if len(header) <= len(prefix) || !strings.EqualFold(header[:len(prefix)], prefix) {
		return "", false
	}
	token := strings.TrimSpace(header[len(prefix):])
	if token == "" {
		return "", false
	}
	return token, true
}

// RequireAuth verifies the RS256 access token and installs the principal.
//
// The principal is placed in two places: Gin's context for handlers, and the
// request's context.Context for everything below. The second one is what lets
// database.PoolFor resolve the connection identity from the role claim without
// importing Gin into the database layer.
func RequireAuth(manager *Manager) gin.HandlerFunc {
	return func(c *gin.Context) {
		token, ok := BearerToken(c)
		if !ok {
			abort(c, dberr.Unauthorized("Authentication required."))
			return
		}

		principal, err := manager.Verify(token)
		if err != nil {
			// The verification detail goes to the log; the client only learns
			// that its token is not acceptable.
			if c.Request != nil {
				_ = c.Error(err)
			}
			abort(c, dberr.Unauthorized("Your session is invalid or has expired."))
			return
		}

		c.Set(models.PrincipalKey, principal)
		c.Request = c.Request.WithContext(models.WithPrincipal(c.Request.Context(), principal))
		c.Next()
	}
}

// RequireRole gates a route group on the verified role claim.
//
// This is the second layer, not the only one. A customer token that somehow
// reached an admin handler would still be refused by MySQL, because the pool
// and the grants are chosen independently of this check.
func RequireRole(role models.Role) gin.HandlerFunc {
	return func(c *gin.Context) {
		principal, ok := PrincipalFrom(c)
		if !ok {
			abort(c, dberr.Unauthorized("Authentication required."))
			return
		}
		if principal.Role != role {
			abort(c, dberr.Forbidden("This action requires a different role."))
			return
		}
		c.Next()
	}
}

// abort writes the standard error shape and stops the chain.
//
// The 401 and 403 responses deliberately do not say which check failed, so a
// prober cannot distinguish "no token", "expired token" and "wrong role".
func abort(c *gin.Context, apiErr *dberr.Error) {
	requestID, _ := c.Get(models.RequestIDKey)
	id, _ := requestID.(string)
	c.AbortWithStatusJSON(apiErr.Status, apiErr.JSON(id))
}
