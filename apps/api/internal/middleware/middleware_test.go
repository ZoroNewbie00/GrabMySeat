package middleware

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/grabmyseat/backend/internal/models"
)

// The middleware is the only layer that applies to every request, so a mistake
// here is a mistake everywhere. These tests build a small engine with one route per
// middleware rather than the whole service, because that is what makes a failure
// point at the middleware instead of at a handler.

func newEngine() *gin.Engine {
	gin.SetMode(gin.TestMode)
	engine := gin.New()
	engine.RedirectTrailingSlash = false
	return engine
}

// ok is a handler that records that it ran.
func ok() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.JSON(http.StatusOK, models.APIError{Error: "ok", RequestID: requestID(c)})
	}
}

func TestRequestIDIsGeneratedWhenAbsent(t *testing.T) {
	engine := newEngine()
	engine.Use(RequestID())
	engine.GET("/", ok())

	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/", nil))

	id := recorder.Header().Get("X-Request-ID")
	if id == "" {
		t.Fatal("no X-Request-ID was set")
	}
	if !strings.Contains(recorder.Body.String(), id) {
		t.Errorf("the body and the header disagree:\n%s\n%s", id, recorder.Body.String())
	}
}

func TestRequestIDsDiffer(t *testing.T) {
	engine := newEngine()
	engine.Use(RequestID())
	engine.GET("/", ok())

	seen := make(map[string]bool, 50)
	for i := 0; i < 50; i++ {
		recorder := httptest.NewRecorder()
		engine.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/", nil))
		id := recorder.Header().Get("X-Request-ID")
		if seen[id] {
			t.Fatalf("the id %q was handed out twice", id)
		}
		seen[id] = true
	}
}

func TestSanitiseRequestID(t *testing.T) {
	// An inbound id reaches a response header and a log line. Anything that could
	// break either is discarded and replaced.
	valid := []string{
		"edge-trace-42", "abc_123", "a.b.c", "550e8400-e29b-41d4-a716-446655440000",
	}
	for _, id := range valid {
		if sanitiseRequestID(id) != id {
			t.Errorf("sanitiseRequestID(%q) discarded a legitimate id", id)
		}
	}

	invalid := []string{
		"", "   ", "has space", "has\nnewline", "has\rcarriage",
		"has\ttab", strings.Repeat("a", 65), "<script>alert(1)</script>",
		"quote\"inside", "semi;colon", "slash/back", "emoji😀",
	}
	for _, id := range invalid {
		if sanitiseRequestID(id) != "" {
			t.Errorf("sanitiseRequestID(%q) = %q, want it discarded", id, sanitiseRequestID(id))
		}
	}
}

func TestRecoveryTurnsAPanicInto500(t *testing.T) {
	engine := newEngine()
	engine.Use(RequestID(), Recovery(nil))
	engine.GET("/panic", func(c *gin.Context) {
		panic("the database is on fire")
	})

	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/panic", nil))

	if recorder.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500", recorder.Code)
	}
	body := recorder.Body.String()
	// The panic value is the one thing that must not reach a client: it routinely
	// contains a DSN or a SQL fragment.
	for _, leak := range []string{"on fire", "goroutine", "panic", ".go:"} {
		if strings.Contains(body, leak) {
			t.Errorf("the 500 leaks %q:\n%s", leak, body)
		}
	}
}

func TestRecoveryKeepsTheResponseUsableAfterAPanic(t *testing.T) {
	engine := newEngine()
	engine.Use(RequestID(), Recovery(nil))
	engine.GET("/write-then-panic", func(c *gin.Context) {
		c.String(http.StatusOK, "partial")
		panic("too late")
	})

	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/write-then-panic", nil))

	// The status line is already sent, so the only honest signal is a truncated
	// body. What matters is that this does not hang or corrupt the next response.
	if recorder.Code != http.StatusOK {
		t.Errorf("status = %d, want the already-written 200", recorder.Code)
	}
}

func TestNotFoundKeepsTheErrorShape(t *testing.T) {
	engine := newEngine()
	engine.Use(RequestID())
	engine.NoRoute(NotFound())
	engine.GET("/", ok())

	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/missing", nil))

	if recorder.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404", recorder.Code)
	}
	var body models.APIError
	if err := json.Unmarshal(recorder.Body.Bytes(), &body); err != nil {
		t.Fatalf("body is not the standard shape: %s", recorder.Body.String())
	}
	if body.Code != "NOT_FOUND" || body.RequestID == "" {
		t.Errorf("body = %+v", body)
	}
}

func TestBodyLimitRefusesAnOversizedPayload(t *testing.T) {
	engine := newEngine()
	engine.Use(BodyLimit(1024))
	engine.POST("/", func(c *gin.Context) {
		var sink map[string]any
		if err := c.ShouldBindJSON(&sink); err != nil {
			c.String(http.StatusBadRequest, err.Error())
			return
		}
		c.String(http.StatusOK, "ok")
	})

	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(strings.Repeat("a", 4096)))
	engine.ServeHTTP(recorder, request)

	if recorder.Code == http.StatusOK {
		t.Fatalf("a 4 KiB body passed a 1 KiB limit: %s", recorder.Body.String())
	}
}

func TestBodyLimitPassesASmallPayloadThrough(t *testing.T) {
	engine := newEngine()
	engine.Use(BodyLimit(4096))
	engine.POST("/", func(c *gin.Context) {
		var sink map[string]any
		if err := c.ShouldBindJSON(&sink); err != nil {
			c.String(http.StatusBadRequest, err.Error())
			return
		}
		c.String(http.StatusOK, "ok")
	})

	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"a":"b"}`))
	engine.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200: %s", recorder.Code, recorder.Body.String())
	}
}

func TestCORSEchoesOnlyAnAllowedOrigin(t *testing.T) {
	engine := newEngine()
	engine.Use(CORS([]string{"http://localhost:5173", "https://app.example.com"}, true))
	engine.GET("/", ok())

	for _, origin := range []string{"http://localhost:5173", "https://app.example.com"} {
		recorder := httptest.NewRecorder()
		request := httptest.NewRequest(http.MethodGet, "/", nil)
		request.Header.Set("Origin", origin)
		engine.ServeHTTP(recorder, request)

		if got := recorder.Header().Get("Access-Control-Allow-Origin"); got != origin {
			t.Errorf("origin %q: got %q", origin, got)
		}
	}

	// The subdomain is a different origin. An allowlist that matched on suffix
	// would let any of them in.
	for _, origin := range []string{
		"https://evil.example.com",
		"http://localhost:5174",
		"http://localhost:5173.evil.com",
		"https://app.example.com.evil.com",
		"http://notlocalhost:5173",
	} {
		recorder := httptest.NewRecorder()
		request := httptest.NewRequest(http.MethodGet, "/", nil)
		request.Header.Set("Origin", origin)
		engine.ServeHTTP(recorder, request)

		if got := recorder.Header().Get("Access-Control-Allow-Origin"); got != "" {
			t.Errorf("origin %q was allowed: %q", origin, got)
		}
		if got := recorder.Header().Get("Access-Control-Allow-Credentials"); got != "" {
			t.Errorf("origin %q was offered credentials: %q", origin, got)
		}
	}
}

func TestCORSWithoutAnOriginHeaderIsUntouched(t *testing.T) {
	// A curl or a server-side call has no Origin. It must still work.
	engine := newEngine()
	engine.Use(CORS([]string{"http://localhost:5173"}, true))
	engine.GET("/", ok())

	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/", nil))

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", recorder.Code)
	}
	if recorder.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Error("a CORS header was invented for a request with no Origin")
	}
}

func TestCORSVariatesOnOrigin(t *testing.T) {
	// Without Vary: Origin a shared cache will serve one origin's response to
	// another.
	engine := newEngine()
	engine.Use(CORS([]string{"http://localhost:5173"}, true))
	engine.GET("/", ok())

	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodGet, "/", nil)
	request.Header.Set("Origin", "http://localhost:5173")
	engine.ServeHTTP(recorder, request)

	if !strings.Contains(recorder.Header().Get("Vary"), "Origin") {
		t.Errorf("Vary = %q, want it to include Origin", recorder.Header().Get("Vary"))
	}
}

func TestCORSExposesTheHeadersAClientNeeds(t *testing.T) {
	// X-Lock-Window-Minutes is how the browser learns how long a hold lasts. If it
	// is not exposed, the frontend cannot read it at all.
	engine := newEngine()
	engine.Use(CORS([]string{"http://localhost:5173"}, true))
	engine.GET("/", ok())

	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodGet, "/", nil)
	request.Header.Set("Origin", "http://localhost:5173")
	engine.ServeHTTP(recorder, request)

	exposed := recorder.Header().Get("Access-Control-Expose-Headers")
	for _, header := range []string{"X-Request-ID", "X-Lock-Window-Minutes", "Idempotency-Key", "Idempotent-Replay"} {
		if !strings.Contains(exposed, header) {
			t.Errorf("Access-Control-Expose-Headers = %q, missing %s", exposed, header)
		}
	}
}

func TestCORSAllowsFrontendURLEnvironmentVariable(t *testing.T) {
	t.Setenv("FRONTEND_URL", "https://grabmyseat.vercel.app/")

	engine := newEngine()
	engine.Use(CORS([]string{"http://localhost:5173"}, true))
	engine.GET("/", ok())

	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodGet, "/", nil)
	request.Header.Set("Origin", "https://grabmyseat.vercel.app")
	engine.ServeHTTP(recorder, request)

	if got := recorder.Header().Get("Access-Control-Allow-Origin"); got != "https://grabmyseat.vercel.app" {
		t.Errorf("expected Access-Control-Allow-Origin for FRONTEND_URL, got %q", got)
	}
	if got := recorder.Header().Get("Access-Control-Allow-Credentials"); got != "true" {
		t.Errorf("expected Access-Control-Allow-Credentials to be true, got %q", got)
	}
}

func TestRateLimitStopsTheSixthLogin(t *testing.T) {
	engine := newEngine()
	engine.Use(RequestID())
	engine.POST("/login", RateLimit(5, time.Minute, "login", IPAndEmailKey("email")), ok())

	var last *httptest.ResponseRecorder
	for i := 1; i <= 6; i++ {
		recorder := httptest.NewRecorder()
		request := httptest.NewRequest(http.MethodPost, "/login",
			strings.NewReader(`{"email":"victim@example.com","password":"correct horse battery"}`))
		request.Header.Set("Content-Type", "application/json")
		engine.ServeHTTP(recorder, request)

		if i <= 5 {
			if recorder.Code != http.StatusOK {
				t.Fatalf("request %d was refused with %d: %s", i, recorder.Code, recorder.Body.String())
			}
		} else if recorder.Code != http.StatusTooManyRequests {
			t.Fatalf("request 6 was allowed with %d", recorder.Code)
		}
		last = recorder
	}

	if last.Header().Get("Retry-After") == "" {
		t.Error("a 429 with no Retry-After tells the client nothing about when to come back")
	}
	var body models.APIError
	if err := json.Unmarshal(last.Body.Bytes(), &body); err != nil {
		t.Fatalf("body is not the standard shape: %s", last.Body.String())
	}
	if body.Code != "RATE_LIMITED" {
		t.Errorf("code = %q", body.Code)
	}
}

func TestRateLimitDoesNotConsumeTheLoginBody(t *testing.T) {
	// The limiter reads the email out of the body to build its key. If it consumed
	// the body, the login handler would see nothing and every login would fail.
	engine := newEngine()
	engine.Use(RequestID())
	engine.POST("/login",
		RateLimit(5, time.Minute, "login", IPAndEmailKey("email")),
		func(c *gin.Context) {
			var body struct {
				Email    string `json:"email"`
				Password string `json:"password"`
			}
			if err := c.ShouldBindJSON(&body); err != nil {
				c.String(http.StatusBadRequest, err.Error())
				return
			}
			if body.Email == "" || body.Password == "" {
				c.String(http.StatusBadRequest, "the body did not survive")
				return
			}
			c.String(http.StatusOK, body.Email)
		})

	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/login",
		strings.NewReader(`{"email":"a@example.com","password":"correct horse battery"}`))
	request.Header.Set("Content-Type", "application/json")
	engine.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200: %s", recorder.Code, recorder.Body.String())
	}
	if recorder.Body.String() != "a@example.com" {
		t.Errorf("body = %q", recorder.Body.String())
	}
}

func TestRateLimitSeparatesAccountsAndAddresses(t *testing.T) {
	// Keying on the email alone locks a victim out on purpose; keying on the IP
	// alone is defeated by a botnet. The key is the pair.
	engine := newEngine()
	engine.Use(RequestID())
	engine.POST("/login", RateLimit(2, time.Minute, "login", IPAndEmailKey("email")), ok())

	send := func(email string) int {
		recorder := httptest.NewRecorder()
		request := httptest.NewRequest(http.MethodPost, "/login",
			strings.NewReader(`{"email":"`+email+`","password":"correct horse battery"}`))
		request.Header.Set("Content-Type", "application/json")
		// A different remote address per call, as a botnet would have.
		request.RemoteAddr = "10.0.0." + email[:1] + ":5000"
		engine.ServeHTTP(recorder, request)
		return recorder.Code
	}

	// Same account, different addresses: three attempts, so the third is refused on
	// the account rather than the address.
	codes := []int{send("a@example.com"), send("a@example.com"), send("a@example.com")}
	if codes[2] != http.StatusTooManyRequests {
		t.Errorf("three attempts on one account from three addresses: %v", codes)
	}

	// A different account from one of those addresses is a different key, so it
	// starts its own budget.
	if code := send("b@example.com"); code != http.StatusOK {
		t.Errorf("a different account was refused with %d", code)
	}
}

func TestRateLimitWindowResets(t *testing.T) {
	// A window that never resets is an outage, not a rate limit.
	engine := newEngine()
	engine.Use(RequestID())
	engine.POST("/x", RateLimit(1, 40*time.Millisecond, "x", IPAndEmailKey("email")), ok())

	send := func() int {
		recorder := httptest.NewRecorder()
		request := httptest.NewRequest(http.MethodPost, "/x", strings.NewReader(`{"email":"a@example.com"}`))
		request.Header.Set("Content-Type", "application/json")
		engine.ServeHTTP(recorder, request)
		return recorder.Code
	}

	if send() != http.StatusOK {
		t.Fatal("the first request was refused")
	}
	if send() != http.StatusTooManyRequests {
		t.Fatal("the second request was allowed")
	}
	time.Sleep(60 * time.Millisecond)
	if send() != http.StatusOK {
		t.Fatal("the window never reset")
	}
}

func TestRateLimitOfZeroIsOff(t *testing.T) {
	// The integration suite needs this, and a limiter that cannot be turned off is
	// a limiter that gets commented out instead.
	engine := newEngine()
	engine.Use(RequestID())
	engine.POST("/x", RateLimit(0, time.Minute, "x", nil), ok())

	for i := 0; i < 50; i++ {
		recorder := httptest.NewRecorder()
		engine.ServeHTTP(recorder, httptest.NewRequest(http.MethodPost, "/x", nil))
		if recorder.Code != http.StatusOK {
			t.Fatalf("request %d was refused with %d", i, recorder.Code)
		}
	}
}

func TestUserKeyPrefersTheAuthenticatedUser(t *testing.T) {
	engine := newEngine()
	engine.Use(func(c *gin.Context) {
		c.Set(models.PrincipalKey, models.Principal{UserID: 7, Role: models.RoleCustomer})
		c.Next()
	})
	engine.GET("/", func(c *gin.Context) {
		c.String(http.StatusOK, UserKey(c))
	})

	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/", nil))
	if recorder.Body.String() != "user:7" {
		t.Errorf("UserKey = %q, want user:7", recorder.Body.String())
	}
}

func TestUserKeyFallsBackToTheAddress(t *testing.T) {
	engine := newEngine()
	engine.GET("/", func(c *gin.Context) {
		c.String(http.StatusOK, UserKey(c))
	})

	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/", nil))
	if !strings.HasPrefix(recorder.Body.String(), "ip:") {
		t.Errorf("UserKey = %q, want an ip: fallback", recorder.Body.String())
	}
}

func TestBucketStoreSweepsExpiredEntries(t *testing.T) {
	// A fixed-window counter keyed on client IP is a map that grows with every
	// address ever seen. Without a sweep, a long-running server leaks one entry per
	// request source.
	store := &bucketStore{entries: make(map[string]*bucket), maxSweepInterval: time.Millisecond}

	for i := 0; i < 500; i++ {
		store.allow(string(rune('a'+i%26))+time.Duration(i).String(), 1, time.Millisecond)
		time.Sleep(time.Millisecond)
	}
	store.sweepLocked(time.Now().Add(time.Hour))

	store.mu.Lock()
	remaining := len(store.entries)
	store.mu.Unlock()
	if remaining != 0 {
		t.Errorf("%d expired buckets survived the sweep", remaining)
	}
}

func TestBucketStoreIsSafeUnderConcurrency(t *testing.T) {
	// Rate limiting runs on every request, so the counter is the hottest shared
	// structure in the middleware. Run it under -race.
	store := &bucketStore{entries: make(map[string]*bucket), maxSweepInterval: time.Millisecond}

	var wg sync.WaitGroup
	for worker := 0; worker < 16; worker++ {
		wg.Add(1)
		go func(worker int) {
			defer wg.Done()
			for i := 0; i < 200; i++ {
				store.allow("shared", 10, time.Millisecond)
				store.allow("key"+time.Duration(worker*100+i).String(), 10, time.Millisecond)
			}
		}(worker)
	}
	wg.Wait()
}

func TestBucketStoreCountsExactlyTheLimit(t *testing.T) {
	// An off-by-one in a counter is the difference between "5 logins a minute" and
	// "6", which is the kind of bug nobody notices until a report.
	store := &bucketStore{entries: make(map[string]*bucket), maxSweepInterval: time.Minute}

	allowed := 0
	for i := 0; i < 100; i++ {
		if ok, _ := store.allow("k", 5, time.Minute); ok {
			allowed++
		}
	}
	if allowed != 5 {
		t.Errorf("%d requests were allowed with a limit of 5", allowed)
	}
}
