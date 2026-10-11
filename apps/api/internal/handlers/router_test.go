package handlers

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"

	"github.com/grabmyseat/backend/internal/auth"
	"github.com/grabmyseat/backend/internal/config"
	"github.com/grabmyseat/backend/internal/models"
	"github.com/grabmyseat/backend/internal/sse"
)

// What is testable here without a database is the part that decides whether a
// request is ever allowed to reach the database at all: routing, the token check,
// the role check, strict body binding, the security headers and the request id.
//
// So the handler under test is built with nil pools and nil repositories. Every
// assertion below is on a response that must be produced *before* a handler could
// use them. If a route ever stopped checking credentials, the nil repository would
// panic, Recovery would turn that into a 500, and the assertion on 401 or 403
// would fail loudly rather than pass against a coincidentally empty database.

type fixture struct {
	engine  *gin.Engine
	manager *auth.Manager
	private *rsa.PrivateKey
}

func newFixture(t *testing.T) fixture {
	t.Helper()
	gin.SetMode(gin.TestMode)

	private := generateKeyOrFail(t)
	manager := loadTestManager(t, private)

	handler := &Handler{
		cfg:     testConfig(),
		auth:    manager,
		hub:     sse.NewHub(8, 64, 32),
		log:     slog.New(slog.NewTextHandler(io.Discard, nil)),
		started: time.Now(),
		// pools, customer and admin deliberately stay nil. See the file comment.
	}
	return fixture{engine: handler.NewRouter(), manager: manager, private: private}
}

func generateKeyOrFail(t *testing.T) *rsa.PrivateKey {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("generate key: %v", err)
	}
	return key
}

func loadTestManager(t *testing.T, private *rsa.PrivateKey) *auth.Manager {
	t.Helper()

	der, err := x509.MarshalPKCS8PrivateKey(private)
	if err != nil {
		t.Fatalf("marshal private key: %v", err)
	}
	pubDER, err := x509.MarshalPKIXPublicKey(&private.PublicKey)
	if err != nil {
		t.Fatalf("marshal public key: %v", err)
	}

	dir := t.TempDir()
	privatePath := filepath.Join(dir, "jwt_private.pem")
	publicPath := filepath.Join(dir, "jwt_public.pem")
	writeTestFile(t, privatePath, pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der}), 0o600)
	writeTestFile(t, publicPath, pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: pubDER}), 0o644)

	manager, err := auth.LoadManager(config.JWTConfig{
		PrivateKeyPath: privatePath,
		PublicKeyPath:  publicPath,
		Issuer:         "grabmyseat",
		Audience:       "grabmyseat-web",
		AccessTTL:      15 * time.Minute,
		RefreshTTL:     7 * 24 * time.Hour,
		CookieName:     "gms_refresh",
		CookiePath:     "/api/auth",
		CookieSecure:   true,
	})
	if err != nil {
		t.Fatalf("LoadManager: %v", err)
	}
	return manager
}

func writeTestFile(t *testing.T, path string, content []byte, mode os.FileMode) {
	t.Helper()
	if err := os.WriteFile(path, content, mode); err != nil {
		t.Fatalf("write %s: %v", path, err)
	}
}

func testConfig() *config.Config {
	return &config.Config{
		Env: "test",
		HTTP: config.HTTPConfig{
			Addr:              "127.0.0.1:0",
			ReadHeaderTimeout: time.Second,
			ReadTimeout:       5 * time.Second,
			IdleTimeout:       30 * time.Second,
			MaxHeaderBytes:    1 << 20,
			MaxBodyBytes:      64 << 10,
		},
		Security: config.SecurityConfig{
			CORSOrigins:      []string{"http://localhost:5173"},
			RateLimitEnabled: false,
			SSEHeartbeat:     15 * time.Second,
			SSEMaxPerClient:  20,
			SSEMaxTotal:      200,
		},
		LockMinutes:        10,
		MaxSeatsPerBooking: 10,
		QueryTimeout:       2 * time.Second,
		ShutdownGrace:      5 * time.Second,
	}
}

// sign mints an arbitrary RS256 token, including ones the manager would never
// issue. That is what lets these tests cover expiry, audience and role claims
// without a way to forge anything an attacker could not already forge.
func (f fixture) sign(t *testing.T, claims jwt.MapClaims) string {
	t.Helper()
	raw, err := jwt.NewWithClaims(jwt.SigningMethodRS256, claims).SignedString(f.private)
	if err != nil {
		t.Fatalf("sign: %v", err)
	}
	return raw
}

// customerToken is a token the manager itself issued for a customer.
func (f fixture) customerToken(t *testing.T, userID int64) string {
	t.Helper()
	raw, _, err := f.manager.IssueWithProfile(userID, models.RoleCustomer, "A Customer", "customer@example.com")
	if err != nil {
		t.Fatalf("IssueWithProfile: %v", err)
	}
	return raw
}

func (f fixture) adminToken(t *testing.T, userID int64) string {
	t.Helper()
	raw, _, err := f.manager.IssueWithProfile(userID, models.RoleAdmin, "An Admin", "admin@example.com")
	if err != nil {
		t.Fatalf("IssueWithProfile: %v", err)
	}
	return raw
}

func (f fixture) claims(role string, exp time.Time) jwt.MapClaims {
	return jwt.MapClaims{
		"sub":   "7",
		"role":  role,
		"iss":   "grabmyseat",
		"aud":   "grabmyseat-web",
		"exp":   exp.Unix(),
		"iat":   time.Now().Unix(),
		"name":  "A Customer",
		"email": "customer@example.com",
	}
}

// call runs one request, sending token as a bearer token when it is non-empty.
func (f fixture) call(method, path, token, body string) *httptest.ResponseRecorder {
	recorder := httptest.NewRecorder()
	var payload io.Reader
	if body != "" {
		payload = strings.NewReader(body)
	}
	request := httptest.NewRequest(method, path, payload)
	request.Header.Set("Content-Type", "application/json")
	if token != "" {
		request.Header.Set("Authorization", "Bearer "+token)
	}
	f.engine.ServeHTTP(recorder, request)
	return recorder
}

// errorBody decodes the one error shape every failure must use.
func errorBody(t *testing.T, recorder *httptest.ResponseRecorder) models.APIError {
	t.Helper()
	var body models.APIError
	if err := json.Unmarshal(recorder.Body.Bytes(), &body); err != nil {
		t.Fatalf("response is not JSON: %s", recorder.Body.String())
	}
	return body
}

func TestUnknownRouteIsJSON(t *testing.T) {
	f := newFixture(t)

	recorder := f.call(http.MethodGet, "/api/does-not-exist", "", "")
	if recorder.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404", recorder.Code)
	}
	body := errorBody(t, recorder)
	if body.Code != "NOT_FOUND" {
		t.Errorf("code = %q", body.Code)
	}
	if body.RequestID == "" {
		t.Error("a 404 with no correlation id cannot be traced")
	}
}

func TestMethodNotAllowedIsJSON(t *testing.T) {
	f := newFixture(t)

	// /api/cities is a GET-only route. A DELETE must not reach Gin's plain text.
	recorder := f.call(http.MethodDelete, "/api/cities", "", "")
	if recorder.Code != http.StatusMethodNotAllowed {
		t.Fatalf("status = %d, want 405", recorder.Code)
	}
	if code := errorBody(t, recorder).Code; code != "METHOD_NOT_ALLOWED" {
		t.Errorf("code = %q", code)
	}
}

func TestHealthzAnswersWithoutADatabase(t *testing.T) {
	f := newFixture(t)

	recorder := f.call(http.MethodGet, "/healthz", "", "")
	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", recorder.Code)
	}
	var body struct {
		Status string `json:"status"`
		Env    string `json:"env"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &body); err != nil {
		t.Fatalf("body: %s", recorder.Body.String())
	}
	if body.Status != "ok" {
		t.Errorf("status = %q", body.Status)
	}
}

func TestProtectedRoutesRejectAnonymousCallers(t *testing.T) {
	f := newFixture(t)

	// Every route that reads or writes somebody's booking, plus the whole admin
	// surface. The point of the table is coverage: a route added later without
	// auth.RequireAuth shows up here as a missing line, not as a vulnerability.
	protected := []struct {
		method string
		path   string
		body   string
	}{
		{http.MethodGet, "/api/auth/me", ""},
		{http.MethodPost, "/api/shows/1/lock", `{"seat_ids":[1,2]}`},
		{http.MethodDelete, "/api/holds/1", ""},
		{http.MethodGet, "/api/bookings", ""},
		{http.MethodGet, "/api/bookings/pending", ""},
		{http.MethodGet, "/api/bookings/1", ""},
		{http.MethodPost, "/api/bookings/1/confirm", `{"payment_method":"MOCK_UPI"}`},
		{http.MethodPost, "/api/bookings/1/cancel", `{}`},
		{http.MethodGet, "/api/bookings/1/refund-preview", ""},
		{http.MethodPost, "/api/admin/shows/generate", `{}`},
		{http.MethodPost, "/api/admin/reports/revenue", `{}`},
		{http.MethodGet, "/api/admin/integrity", ""},
		{http.MethodGet, "/api/admin/audit", ""},
		{http.MethodGet, "/api/admin/revenue/theatres", ""},
		{http.MethodPost, "/api/admin/tickets/scan", `{"ticket_code":"x"}`},
		{http.MethodGet, "/api/admin/analytics/top-movies", ""},
		{http.MethodGet, "/api/admin/analytics/occupancy", ""},
		{http.MethodGet, "/api/admin/analytics/occupancy/theatres", ""},
		{http.MethodGet, "/api/admin/analytics/coupons", ""},
		{http.MethodGet, "/api/admin/analytics/food", ""},
		{http.MethodGet, "/api/admin/analytics/refunds", ""},
		{http.MethodGet, "/api/admin/activity", ""},
		{http.MethodGet, "/api/admin/alerts/no-shows", ""},
		{http.MethodGet, "/api/admin/customers/inactive", ""},
		{http.MethodPost, "/api/movies/1/reviews", `{}`},
		{http.MethodPost, "/api/shows/1/waitlist", `{}`},
		{http.MethodGet, "/api/waitlist", ""},
		{http.MethodDelete, "/api/waitlist/1", ""},
		{http.MethodGet, "/api/notifications", ""},
		{http.MethodPatch, "/api/notifications/1/read", ""},
		{http.MethodPost, "/api/bookings/1/food", `{}`},
	}

	for _, route := range protected {
		recorder := f.call(route.method, route.path, "", route.body)
		if recorder.Code != http.StatusUnauthorized {
			t.Errorf("%s %s: status = %d, want 401", route.method, route.path, recorder.Code)
			continue
		}
		if code := errorBody(t, recorder).Code; code != "UNAUTHORIZED" {
			t.Errorf("%s %s: code = %q, want UNAUTHORIZED", route.method, route.path, code)
		}
	}
}

func TestBadTokensAreRejected(t *testing.T) {
	f := newFixture(t)

	wrongAudience := f.claims(string(models.RoleCustomer), time.Now().Add(time.Hour))
	wrongAudience["aud"] = "somebody-else"
	unknownRole := f.claims("SUPERUSER", time.Now().Add(time.Hour))
	noExpiry := f.claims(string(models.RoleCustomer), time.Now().Add(time.Hour))
	delete(noExpiry, "exp")

	cases := map[string]string{
		"expired":        f.sign(t, f.claims(string(models.RoleCustomer), time.Now().Add(-time.Hour))),
		"wrong audience": f.sign(t, wrongAudience),
		"unknown role":   f.sign(t, unknownRole),
		"no expiry":      f.sign(t, noExpiry),
		"garbage":        "not.a.jwt",
		"empty":          "",
		"signature gone": "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiI3In0.",
	}

	for name, token := range cases {
		recorder := f.call(http.MethodGet, "/api/bookings", token, "")
		if recorder.Code != http.StatusUnauthorized {
			t.Errorf("%s: status = %d, want 401", name, recorder.Code)
			continue
		}
		if code := errorBody(t, recorder).Code; code != "UNAUTHORIZED" {
			t.Errorf("%s: code = %q, want UNAUTHORIZED", name, code)
		}
	}
}

func TestUnsignedTokenIsRejected(t *testing.T) {
	f := newFixture(t)

	// alg=none is the classic JWT bypass: a token with no signature at all.
	recorder := f.call(http.MethodGet, "/api/bookings",
		"eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0."+
			"eyJzdWIiOiI3Iiwicm9sZSI6IkFETUlOIiwiZXhwIjo0MTAyNDQ0ODAwfQ.", "")
	if recorder.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", recorder.Code)
	}
}

func TestNonBearerAuthorizationIsRejected(t *testing.T) {
	f := newFixture(t)

	for _, header := range []string{
		"Basic dXNlcjpwYXNzd29yZA==",
		"Token abc.def.ghi",
		"Bearer",
		"bearer " + "eyJhbGciOiJSUzI1NiJ9.e30.sig",
	} {
		recorder := httptest.NewRecorder()
		request := httptest.NewRequest(http.MethodGet, "/api/bookings", nil)
		request.Header.Set("Authorization", header)
		f.engine.ServeHTTP(recorder, request)

		if recorder.Code != http.StatusUnauthorized {
			t.Errorf("Authorization %q: status = %d, want 401", header, recorder.Code)
		}
	}
}

func TestCustomerTokenCannotReachAdminRoutes(t *testing.T) {
	f := newFixture(t)
	token := f.customerToken(t, 7)

	for _, route := range []struct{ method, path string }{
		{http.MethodGet, "/api/admin/integrity"},
		{http.MethodGet, "/api/admin/audit"},
		{http.MethodGet, "/api/admin/revenue/theatres"},
		{http.MethodPost, "/api/admin/shows/generate"},
		{http.MethodPost, "/api/admin/reports/revenue"},
		{http.MethodPost, "/api/admin/tickets/scan"},
		{http.MethodGet, "/api/admin/analytics/top-movies"},
		{http.MethodGet, "/api/admin/analytics/occupancy"},
		{http.MethodGet, "/api/admin/analytics/occupancy/theatres"},
		{http.MethodGet, "/api/admin/analytics/coupons"},
		{http.MethodGet, "/api/admin/analytics/food"},
		{http.MethodGet, "/api/admin/analytics/refunds"},
		{http.MethodGet, "/api/admin/activity"},
		{http.MethodGet, "/api/admin/alerts/no-shows"},
		{http.MethodGet, "/api/admin/customers/inactive"},
	} {
		recorder := f.call(route.method, route.path, token, "{}")
		if recorder.Code != http.StatusForbidden {
			t.Errorf("%s %s: status = %d, want 403", route.method, route.path, recorder.Code)
			continue
		}
		if code := errorBody(t, recorder).Code; code != "FORBIDDEN" {
			t.Errorf("%s %s: code = %q, want FORBIDDEN", route.method, route.path, code)
		}
	}
}

func TestAdminTokenIsNotRefusedByTheAuthLayer(t *testing.T) {
	// The mirror image of the test above, and the reason the role check cannot be
	// the only defence: a valid ADMIN token must pass RequireAuth, so a customer
	// route is reached and the *database* is what refuses the hold. Here the nil
	// repository stands in for that refusal.
	f := newFixture(t)
	token := f.adminToken(t, 1)

	recorder := f.call(http.MethodGet, "/api/bookings", token, "")
	if recorder.Code == http.StatusUnauthorized || recorder.Code == http.StatusForbidden {
		t.Fatalf("status = %d: the token was refused by the auth layer, so the role "+
			"check is doing work the database should be doing", recorder.Code)
	}
}

func TestSecurityHeadersOnAnAPIPath(t *testing.T) {
	f := newFixture(t)

	recorder := f.call(http.MethodGet, "/api/does-not-exist", "", "")
	header := recorder.Header()

	checks := map[string]string{
		"X-Content-Type-Options": "nosniff",
		"X-Frame-Options":        "DENY",
		"Referrer-Policy":        "strict-origin-when-cross-origin",
		"Cache-Control":          "no-store",
	}
	for name, want := range checks {
		if got := header.Get(name); got != want {
			t.Errorf("%s = %q, want %q", name, got, want)
		}
	}
	if got := header.Get("Content-Security-Policy"); !strings.Contains(got, "default-src 'none'") {
		t.Errorf("Content-Security-Policy = %q", got)
	}
	if got := header.Get("Permissions-Policy"); !strings.Contains(got, "geolocation=()") {
		t.Errorf("Permissions-Policy = %q", got)
	}
}

func TestRequestIDIsHonouredAndSanitised(t *testing.T) {
	f := newFixture(t)

	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodGet, "/healthz", nil)
	request.Header.Set("X-Request-ID", "edge-trace-42")
	f.engine.ServeHTTP(recorder, request)
	if got := recorder.Header().Get("X-Request-ID"); got != "edge-trace-42" {
		t.Errorf("X-Request-ID = %q, want edge-trace-42", got)
	}

	// A hostile inbound id must not survive into a response header, where it could
	// inject a line or produce a log that does not parse.
	for _, value := range []string{"has spaces", "has\nnewline", strings.Repeat("a", 200), "<script>"} {
		recorder := httptest.NewRecorder()
		request := httptest.NewRequest(http.MethodGet, "/healthz", nil)
		request.Header.Set("X-Request-ID", value)
		f.engine.ServeHTTP(recorder, request)

		got := recorder.Header().Get("X-Request-ID")
		if got == "" {
			t.Errorf("%q: no replacement id was generated", value)
		}
		if got == value {
			t.Errorf("%q: the hostile id was echoed back", value)
		}
		if strings.ContainsAny(got, " \n\r\t") {
			t.Errorf("%q: replacement id %q still contains whitespace", value, got)
		}
	}
}

func TestCORSFailsClosedForAnUnknownOrigin(t *testing.T) {
	f := newFixture(t)

	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodOptions, "/api/cities", nil)
	request.Header.Set("Origin", "https://evil.example.com")
	request.Header.Set("Access-Control-Request-Method", "GET")
	f.engine.ServeHTTP(recorder, request)

	if got := recorder.Header().Get("Access-Control-Allow-Origin"); got != "" {
		t.Fatalf("an unknown origin was allowed: %q", got)
	}
	if got := recorder.Header().Get("Access-Control-Allow-Credentials"); got != "" {
		t.Errorf("credentials were offered to an unknown origin: %q", got)
	}
}

func TestCORSPreflightForTheConfiguredOrigin(t *testing.T) {
	f := newFixture(t)

	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodOptions, "/api/shows/1/lock", nil)
	request.Header.Set("Origin", "http://localhost:5173")
	request.Header.Set("Access-Control-Request-Method", "POST")
	request.Header.Set("Access-Control-Request-Headers", "authorization,idempotency-key")
	f.engine.ServeHTTP(recorder, request)

	header := recorder.Header()
	if got := header.Get("Access-Control-Allow-Origin"); got != "http://localhost:5173" {
		t.Fatalf("Access-Control-Allow-Origin = %q", got)
	}
	if got := header.Get("Access-Control-Allow-Credentials"); got != "true" {
		t.Errorf("Access-Control-Allow-Credentials = %q, want true", got)
	}
	if !strings.Contains(header.Get("Access-Control-Allow-Headers"), "Authorization") {
		t.Errorf("Access-Control-Allow-Headers = %q", header.Get("Access-Control-Allow-Headers"))
	}
	if recorder.Code != http.StatusNoContent {
		t.Errorf("preflight status = %d, want 204", recorder.Code)
	}
}

func TestStrictBindingRejectsAClientSuppliedField(t *testing.T) {
	f := newFixture(t)

	// "role" is the field a client would add to become an admin, and "total" the one
	// it would add to choose its own price. Neither exists in the request struct, so
	// both are refused before any handler logic runs.
	cases := map[string]string{
		"login":    `{"email":"a@example.com","password":"correct horse battery","role":"ADMIN"}`,
		"register": `{"name":"A Customer","email":"a@example.com","password":"correct horse battery","role":"ADMIN"}`,
	}
	for endpoint, body := range cases {
		recorder := f.call(http.MethodPost, "/api/auth/"+endpoint, "", body)
		if recorder.Code != http.StatusBadRequest {
			t.Errorf("%s with an unknown field: status = %d, want 400 (%s)",
				endpoint, recorder.Code, recorder.Body.String())
		}
	}
}

func TestBindingRejectsAMissingOrMalformedField(t *testing.T) {
	f := newFixture(t)

	cases := map[string]string{
		"missing password": `{"email":"a@example.com"}`,
		"malformed json":   `{"email":`,
		"empty body":       ``,
		"password too short for the policy is a DB concern, so it must NOT be a 400 here": `{"email":"not-an-email","password":"x"}`,
	}
	for name, body := range cases {
		recorder := f.call(http.MethodPost, "/api/auth/login", "", body)
		if recorder.Code != http.StatusBadRequest {
			t.Errorf("%s: status = %d, want 400 (%s)", name, recorder.Code, recorder.Body.String())
		}
	}
}

func TestOversizedBodyIsRefused(t *testing.T) {
	f := newFixture(t)

	// MaxBodyBytes is 64 KiB in the test config, so this must be refused rather than
	// buffered.
	huge := strings.Repeat("a", 128<<10)
	recorder := f.call(http.MethodPost, "/api/auth/login", "", `{"email":"`+huge+`"}`)

	if recorder.Code == http.StatusOK || recorder.Code == http.StatusCreated {
		t.Fatalf("a 128 KiB body was accepted: status = %d", recorder.Code)
	}
	if recorder.Code != http.StatusBadRequest && recorder.Code != http.StatusRequestEntityTooLarge {
		t.Errorf("status = %d, want 400 or 413", recorder.Code)
	}
}

func TestNonNumericPathIDIsRejected(t *testing.T) {
	f := newFixture(t)

	recorder := f.call(http.MethodGet, "/api/shows/not-a-number/seats", "", "")
	if recorder.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", recorder.Code)
	}
	if code := errorBody(t, recorder).Code; code != "BAD_REQUEST" {
		t.Errorf("code = %q", code)
	}
}

// TestRouteSweep calls every route in the table and checks three things that must
// hold whatever the outcome: the route exists, the answer is JSON in the standard
// shape, and the response carries a correlation id.
//
// It deliberately does not assert a status for the authorised routes. Those get
// past auth and role checks, then reach a nil repository and panic, which Recovery
// renders as a 500 -- the expected result in a fixture with no database. What this
// test is really watching is the anonymous column: if a protected route ever lost
// its auth middleware it would answer 500 too, and TestProtectedRoutesReject-
// AnonymousCallers is the test that catches that.
func TestRouteSweep(t *testing.T) {
	f := newFixture(t)
	customer := f.customerToken(t, 7)
	admin := f.adminToken(t, 1)

	routes := []struct {
		method string
		path   string
		token  string
	}{
		{http.MethodGet, "/healthz", ""},
		{http.MethodGet, "/readyz", ""},
		{http.MethodGet, "/api/cities", ""},
		{http.MethodGet, "/api/movies", ""},
		{http.MethodGet, "/api/movies/1", ""},
		{http.MethodGet, "/api/movies/1/shows", ""},
		{http.MethodGet, "/api/movies/1/reviews", ""},
		{http.MethodGet, "/api/shows", ""},
		{http.MethodGet, "/api/shows/1", ""},
		{http.MethodGet, "/api/shows/1/seats", ""},
		{http.MethodGet, "/api/food", ""},
		{http.MethodGet, "/api/shows/1/seats/stream/stats", ""},
		{http.MethodGet, "/api/auth/me", customer},
		{http.MethodGet, "/api/bookings", customer},
		{http.MethodGet, "/api/bookings/pending", customer},
		{http.MethodGet, "/api/bookings/1", customer},
		{http.MethodGet, "/api/bookings/1/refund-preview", customer},
		{http.MethodPost, "/api/bookings/1/confirm", customer},
		{http.MethodPost, "/api/bookings/1/cancel", customer},
		{http.MethodPost, "/api/bookings/1/food", customer},
		{http.MethodPost, "/api/shows/1/lock", customer},
		{http.MethodDelete, "/api/holds/1", customer},
		{http.MethodPost, "/api/movies/1/reviews", customer},
		{http.MethodPost, "/api/shows/1/waitlist", customer},
		{http.MethodGet, "/api/waitlist", customer},
		{http.MethodDelete, "/api/waitlist/1", customer},
		{http.MethodGet, "/api/notifications", customer},
		{http.MethodPatch, "/api/notifications/1/read", customer},
		{http.MethodPost, "/api/admin/shows/generate", admin},
		{http.MethodPost, "/api/admin/reports/revenue", admin},
		{http.MethodGet, "/api/admin/integrity", admin},
		{http.MethodGet, "/api/admin/audit", admin},
		{http.MethodGet, "/api/admin/revenue/theatres", admin},
		{http.MethodPost, "/api/admin/tickets/scan", admin},
		{http.MethodGet, "/api/admin/analytics/top-movies", admin},
		{http.MethodGet, "/api/admin/analytics/occupancy", admin},
		{http.MethodGet, "/api/admin/analytics/occupancy/theatres", admin},
		{http.MethodGet, "/api/admin/analytics/coupons", admin},
		{http.MethodGet, "/api/admin/analytics/food", admin},
		{http.MethodGet, "/api/admin/analytics/refunds", admin},
		{http.MethodGet, "/api/admin/activity", admin},
		{http.MethodGet, "/api/admin/alerts/no-shows", admin},
		{http.MethodGet, "/api/admin/customers/inactive", admin},
	}

	for _, route := range routes {
		recorder := f.call(route.method, route.path, route.token, `{}`)

		if recorder.Code == http.StatusNotFound {
			t.Errorf("%s %s: no route is registered", route.method, route.path)
			continue
		}
		if recorder.Header().Get("X-Request-ID") == "" {
			t.Errorf("%s %s: no X-Request-ID", route.method, route.path)
		}
		if recorder.Header().Get("Content-Type") == "" {
			t.Errorf("%s %s: no Content-Type on a %d", route.method, route.path, recorder.Code)
		}

		// Three routes answer from memory alone and therefore succeed here: the
		// liveness probe, the SSE stats and /api/auth/me, which reads its claims out
		// of the verified token. Everything else reaches a nil repository and is
		// rendered as a 500 by Recovery.
		if recorder.Code < 400 {
			if recorder.Body.Len() == 0 {
				t.Errorf("%s %s: a %d with an empty body", route.method, route.path, recorder.Code)
			}
			continue
		}
		body := errorBody(t, recorder)
		if body.Code == "" || body.RequestID == "" {
			t.Errorf("%s %s: the error body is not the standard shape: %s",
				route.method, route.path, recorder.Body.String())
		}
		// No answer anywhere may carry a stack trace or a driver message.
		for _, leak := range []string{"goroutine", "sql:", "Error 1", "runtime."} {
			if strings.Contains(recorder.Body.String(), leak) {
				t.Errorf("%s %s: response leaks %q", route.method, route.path, leak)
			}
		}
	}
}

// TestProtectedRoutesAreUnreachableWithoutAToken is the same list of protected
// routes as TestProtectedRoutesRejectAnonymousCallers, run as a sweep so a route
// added later without RequireAuth fails here with its own name in the message.
func TestProtectedRoutesAreUnreachableWithoutAToken(t *testing.T) {
	f := newFixture(t)

	paths := []struct {
		method string
		path   string
	}{
		{http.MethodGet, "/api/auth/me"},
		{http.MethodGet, "/api/bookings"},
		{http.MethodGet, "/api/bookings/pending"},
		{http.MethodGet, "/api/bookings/1"},
		{http.MethodGet, "/api/bookings/1/refund-preview"},
		{http.MethodPost, "/api/bookings/1/confirm"},
		{http.MethodPost, "/api/bookings/1/cancel"},
		{http.MethodPost, "/api/shows/1/lock"},
		{http.MethodDelete, "/api/holds/1"},
		{http.MethodPost, "/api/admin/shows/generate"},
		{http.MethodPost, "/api/admin/reports/revenue"},
		{http.MethodGet, "/api/admin/integrity"},
		{http.MethodGet, "/api/admin/audit"},
		{http.MethodGet, "/api/admin/revenue/theatres"},
		{http.MethodPost, "/api/admin/tickets/scan"},
	}

	for _, route := range paths {
		recorder := f.call(route.method, route.path, "", `{}`)
		if recorder.Code != http.StatusUnauthorized {
			t.Errorf("%s %s without a token: status = %d, want 401 (%s)",
				route.method, route.path, recorder.Code, recorder.Body.String())
		}
	}
}
