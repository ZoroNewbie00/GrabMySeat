// Package middleware holds the cross-cutting Gin handlers: correlation ids,
// access logging, panic recovery, security headers, body limits, CORS and rate
// limiting.
//
// None of these enforce a business rule. They exist so a single mistake in one
// handler cannot become a missing security header, a missing request id or an
// unbounded request body across the whole service.
package middleware

import (
	"crypto/rand"
	"encoding/hex"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/grabmyseat/backend/internal/models"
)

// RequestID assigns a correlation id to every request.
//
// An inbound X-Request-ID is honoured so a trace started at the edge keeps its
// id, but it is length-capped and stripped of anything that could break a log
// line.
func RequestID() gin.HandlerFunc {
	return func(c *gin.Context) {
		id := sanitiseRequestID(c.GetHeader("X-Request-ID"))
		if id == "" {
			id = newRequestID()
		}
		c.Set(models.RequestIDKey, id)
		c.Writer.Header().Set("X-Request-ID", id)
		c.Request = c.Request.WithContext(models.WithRequestID(c.Request.Context(), id))
		c.Next()
	}
}

func newRequestID() string {
	buf := make([]byte, 12)
	if _, err := rand.Read(buf); err != nil {
		return time.Now().UTC().Format("20060102T150405.000000000")
	}
	return hex.EncodeToString(buf)
}

func sanitiseRequestID(in string) string {
	in = strings.TrimSpace(in)
	if in == "" || len(in) > 64 {
		return ""
	}
	for _, r := range in {
		switch {
		case r >= 'a' && r <= 'z', r >= 'A' && r <= 'Z', r >= '0' && r <= '9', r == '-', r == '_', r == '.':
		default:
			return ""
		}
	}
	return in
}

// SecureHeaders sets the response headers that cost nothing and remove whole
// classes of browser-side attack.
func SecureHeaders() gin.HandlerFunc {
	return func(c *gin.Context) {
		header := c.Writer.Header()
		header.Set("X-Content-Type-Options", "nosniff")
		header.Set("X-Frame-Options", "DENY")
		header.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		header.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		header.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		if c.Request.TLS != nil {
			header.Set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
		}
		// Personal data must not sit in a shared cache.
		if strings.HasPrefix(c.Request.URL.Path, "/api/") {
			header.Set("Cache-Control", "no-store")
		}
		c.Next()
	}
}

// BodyLimit caps the request body so a single client cannot make the service
// buffer an unbounded payload.
func BodyLimit(maxBytes int64) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.Body != nil {
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxBytes)
		}
		c.Next()
	}
}

// CORS applies an exact origin allowlist.
//
// The wildcard is never sent together with credentials, and the Origin header is
// echoed only when it is in the allowlist. A misconfigured allowlist therefore
// fails closed.
func CORS(origins []string, allowCredentials bool) gin.HandlerFunc {
	allowed := make(map[string]struct{}, len(origins))
	for _, origin := range origins {
		cleaned := strings.TrimRight(strings.TrimSpace(origin), "/")
		if cleaned != "" {
			allowed[cleaned] = struct{}{}
		}
	}

	// Check FRONTEND_URL env var and merge any origins into the allowlist
	if frontendURL := os.Getenv("FRONTEND_URL"); strings.TrimSpace(frontendURL) != "" {
		for _, part := range strings.Split(frontendURL, ",") {
			cleaned := strings.TrimRight(strings.TrimSpace(part), "/")
			if cleaned != "" {
				allowed[cleaned] = struct{}{}
			}
		}
	}

	allowedMethods := "GET, POST, PUT, PATCH, DELETE, OPTIONS"
	allowedHeaders := "Accept, Authorization, Content-Type, Idempotency-Key, Last-Event-ID, X-Requested-With"

	return func(c *gin.Context) {
		rawOrigin := c.GetHeader("Origin")
		if rawOrigin == "" {
			c.Next()
			return
		}
		origin := strings.TrimRight(strings.TrimSpace(rawOrigin), "/")
		if _, ok := allowed[origin]; !ok {
			// Not an allowed origin: do not add CORS headers at all. The
			// browser then blocks the response, which is the desired outcome.
			c.Next()
			return
		}

		header := c.Writer.Header()
		header.Set("Access-Control-Allow-Origin", origin)
		header.Set("Access-Control-Allow-Methods", allowedMethods)
		header.Set("Access-Control-Allow-Headers", allowedHeaders)
		header.Set("Access-Control-Expose-Headers", "X-Request-ID, X-Lock-Window-Minutes, Idempotency-Key, Idempotent-Replay")
		header.Set("Access-Control-Max-Age", "600")
		if allowCredentials {
			header.Set("Access-Control-Allow-Credentials", "true")
		}
		header.Add("Vary", "Origin")

		if c.Request.Method == http.MethodOptions {
			c.AbortWithStatus(http.StatusNoContent)
			return
		}
		c.Next()
	}
}
