package middleware

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/grabmyseat/backend/internal/models"
)

// RateLimit is a fixed-window counter.
//
// It is deliberately not a dependency: the policy that matters for this project
// is "login is 5 a minute and the seat lock is 10 a minute", and a 60-line
// counter expresses that exactly.
//
// Keys are chosen by keyFn. Login keys on the email as well as the IP, because
// keying on the email alone lets an attacker lock a victim out on purpose, and
// keying on the IP alone is defeated by a botnet.
func RateLimit(limit int, window time.Duration, name string, keyFn func(*gin.Context) string) gin.HandlerFunc {
	if limit <= 0 {
		return func(c *gin.Context) { c.Next() }
	}
	if window <= 0 {
		window = time.Minute
	}
	if keyFn == nil {
		keyFn = func(c *gin.Context) string { return c.ClientIP() }
	}

	buckets := &bucketStore{entries: make(map[string]*bucket), maxSweepInterval: window}

	return func(c *gin.Context) {
		key := name + "|" + keyFn(c)
		allowed, retryAfter := buckets.allow(key, limit, window)
		if !allowed {
			c.Header("Retry-After", strconv.Itoa(int(retryAfter.Seconds())+1))
			id, _ := c.Get(models.RequestIDKey)
			requestID, _ := id.(string)
			c.AbortWithStatusJSON(http.StatusTooManyRequests, models.APIError{
				Error:     "Too many requests. Please slow down.",
				Code:      "RATE_LIMITED",
				RequestID: requestID,
			})
			return
		}
		c.Next()
	}
}

// UserKey rates a route per authenticated user, falling back to the client IP
// for an anonymous caller. Used for the seat lock so one script cannot hoard
// seats from a shared address.
func UserKey(c *gin.Context) string {
	if value, ok := c.Get(models.PrincipalKey); ok {
		if principal, ok := value.(models.Principal); ok && principal.UserID > 0 {
			return "user:" + strconv.FormatInt(principal.UserID, 10)
		}
	}
	return "ip:" + c.ClientIP()
}

// emailKey caches the parsed email on the Gin context so a rate-limit key
// function does not have to read the body twice.
const emailKey = "gms.ratelimit.email"

// maxKeyBodyBytes bounds how much of a body the key function will look at. A
// login body is well under 200 bytes; anything larger is not a login request and
// is not worth parsing.
const maxKeyBodyBytes = 4096

// IPAndEmailKey rates login on the pair, so neither a single account nor a
// single address can be brute forced on its own.
//
// The body is read and replaced rather than consumed, because the login handler
// still has to decode it. The replacement is a buffer over the same bytes, so
// nothing is lost and the handler sees an ordinary io.ReadCloser.
func IPAndEmailKey(emailField string) func(*gin.Context) string {
	return func(c *gin.Context) string {
		email := ""
		if value, ok := c.Get(emailKey); ok {
			email, _ = value.(string)
		} else {
			email = readEmailField(c, emailField)
			c.Set(emailKey, email)
		}
		if email == "" {
			email = strings.ToLower(strings.TrimSpace(c.GetHeader("X-Auth-Email")))
		}
		return c.ClientIP() + "|" + email
	}
}

// readEmailField pulls one field out of a small JSON body without consuming it.
func readEmailField(c *gin.Context, field string) string {
	if c.Request == nil || c.Request.Body == nil {
		return ""
	}
	if !strings.Contains(c.Request.Header.Get("Content-Type"), "application/json") {
		// Form-encoded login: PostForm parses and caches it for the handler too.
		return strings.ToLower(strings.TrimSpace(c.PostForm(field)))
	}

	body, err := io.ReadAll(io.LimitReader(c.Request.Body, maxKeyBodyBytes))
	c.Request.Body = io.NopCloser(bytes.NewReader(body))
	if err != nil {
		return ""
	}
	var probe map[string]any
	if err := json.Unmarshal(body, &probe); err != nil {
		return ""
	}
	value, _ := probe[field].(string)
	return strings.ToLower(strings.TrimSpace(value))
}

type bucket struct {
	count     int
	windowEnd time.Time
}

type bucketStore struct {
	mu               sync.Mutex
	entries          map[string]*bucket
	lastSweep        time.Time
	maxSweepInterval time.Duration
}

// allow reports whether the key may proceed, and how long the caller should wait
// if not.
func (s *bucketStore) allow(key string, limit int, window time.Duration) (bool, time.Duration) {
	now := time.Now()

	s.mu.Lock()
	defer s.mu.Unlock()

	s.sweepLocked(now)

	entry, ok := s.entries[key]
	if !ok || now.After(entry.windowEnd) {
		s.entries[key] = &bucket{count: 1, windowEnd: now.Add(window)}
		return true, 0
	}
	if entry.count >= limit {
		return false, time.Until(entry.windowEnd)
	}
	entry.count++
	return true, 0
}

// sweepLocked drops expired buckets so the map cannot grow without bound on a
// long-running server.
func (s *bucketStore) sweepLocked(now time.Time) {
	if now.Sub(s.lastSweep) < s.maxSweepInterval {
		return
	}
	s.lastSweep = now
	for key, entry := range s.entries {
		if now.After(entry.windowEnd) {
			delete(s.entries, key)
		}
	}
}
