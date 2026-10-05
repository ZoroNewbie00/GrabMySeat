package middleware

import (
	"log/slog"
	"net/http"
	"runtime/debug"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/grabmyseat/backend/internal/models"
)

// Logger writes one structured line per request.
//
// It logs the user id, never the email, and it deliberately does not log query
// strings or bodies: those are where tokens and personal data hide. The SQL
// Inspector ring buffer, not the access log, is where a teacher can see
// parameters during the demo.
func Logger(log *slog.Logger) gin.HandlerFunc {
	if log == nil {
		log = slog.Default()
	}
	return func(c *gin.Context) {
		started := time.Now()
		c.Next()

		attrs := []any{
			"request_id", requestID(c),
			"method", c.Request.Method,
			"path", c.Request.URL.Path,
			"route", c.FullPath(),
			"status", c.Writer.Status(),
			"latency_ms", time.Since(started).Milliseconds(),
			"bytes", c.Writer.Size(),
			"client_ip", c.ClientIP(),
		}
		if id := principalUserID(c); id != 0 {
			attrs = append(attrs, "user_id", id)
		}
		if errs := c.Errors.ByType(gin.ErrorTypePrivate).String(); errs != "" {
			attrs = append(attrs, "errors", errs)
		}

		switch {
		case c.Writer.Status() >= 500:
			log.Error("request failed", attrs...)
		case c.Writer.Status() >= 400:
			log.Warn("request rejected", attrs...)
		default:
			log.Info("request", attrs...)
		}
	}
}

// Recovery converts a panic into a 500 without leaking the panic value.
//
// The panic is logged with its stack, which is the only place a stack belongs;
// the client receives the standard error shape plus the correlation id, so the
// incident can be found without the user seeing internals.
func Recovery(log *slog.Logger) gin.HandlerFunc {
	if log == nil {
		log = slog.Default()
	}
	return func(c *gin.Context) {
		defer func() {
			recovered := recover()
			if recovered == nil {
				return
			}
			if recovered == http.ErrAbortHandler {
				panic(recovered)
			}
			log.Error("panic recovered",
				"request_id", requestID(c),
				"path", c.Request.URL.Path,
				"panic", recovered,
				"stack", string(debug.Stack()),
			)
			if c.Writer.Written() {
				// Part of the response is already on the wire; aborting the
				// chain is the only honest signal left.
				c.Abort()
				return
			}
			c.AbortWithStatusJSON(http.StatusInternalServerError, models.APIError{
				Error:     "Something went wrong. Please try again.",
				Code:      "INTERNAL",
				RequestID: requestID(c),
			})
		}()
		c.Next()
	}
}

// NotFound keeps 404s in the standard error shape instead of Gin's plain text.
func NotFound() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.JSON(http.StatusNotFound, models.APIError{
			Error:     "No such endpoint.",
			Code:      "NOT_FOUND",
			RequestID: requestID(c),
		})
	}
}

func requestID(c *gin.Context) string {
	if value, ok := c.Get(models.RequestIDKey); ok {
		if id, ok := value.(string); ok {
			return id
		}
	}
	return models.RequestIDFrom(c.Request.Context())
}

func principalUserID(c *gin.Context) int64 {
	value, ok := c.Get(models.PrincipalKey)
	if !ok {
		return 0
	}
	principal, ok := value.(models.Principal)
	if !ok {
		return 0
	}
	return principal.UserID
}
