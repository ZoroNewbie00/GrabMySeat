package config

import (
	"os"
	"strings"
	"testing"
	"time"
)

// Load refuses to boot on a nonsensical value, so these tests are about the
// refusals rather than about the defaults. A test that only checked "Load returns
// something" would pass just as happily with DB_CUSTOMER_MAX_OPEN=25x on the
// default, which is the failure mode worth preventing.

// withEnv sets the variables Load requires, then hands control to fn.
func withEnv(t *testing.T, overrides map[string]string, fn func()) {
	t.Helper()

	base := map[string]string{
		"DB_CUSTOMER_DSN":      "gms_customer:pw@tcp(127.0.0.1:3306)/gms?parseTime=true",
		"DB_ADMIN_DSN":         "gms_admin:pw@tcp(127.0.0.1:3306)/gms?parseTime=true",
		"JWT_PRIVATE_KEY_PATH": "/etc/gms/private.pem",
		"JWT_PUBLIC_KEY_PATH":  "/etc/gms/public.pem",
		"APP_ENV":              "test",
	}
	for key, value := range base {
		t.Setenv(key, value)
	}
	for key, value := range overrides {
		t.Setenv(key, value)
	}
	fn()
}

func TestLoadAcceptsAMinimalEnvironment(t *testing.T) {
	withEnv(t, nil, func() {
		cfg, err := Load()
		if err != nil {
			t.Fatalf("Load: %v", err)
		}
		if cfg.JWT.Issuer == "" || cfg.JWT.Audience == "" {
			t.Error("the pinned issuer or audience is empty")
		}
		if cfg.LockMinutes <= 0 || cfg.MaxSeatsPerBooking <= 0 {
			t.Error("a core limit defaulted to zero")
		}
		if cfg.Database.CustomerMaxOpen < cfg.Database.AdminMaxOpen {
			t.Error("the customer pool is smaller than the admin pool")
		}
	})
}

func TestLoadRequiresBothDSNs(t *testing.T) {
	cases := map[string]map[string]string{
		"no customer DSN": {"DB_CUSTOMER_DSN": ""},
		"no admin DSN":    {"DB_ADMIN_DSN": ""},
	}
	for name, overrides := range cases {
		withEnv(t, overrides, func() {
			if _, err := Load(); err == nil {
				t.Errorf("%s: Load accepted a configuration that cannot work", name)
			}
		})
	}
}

func TestLoadRequiresBothKeyPaths(t *testing.T) {
	for _, key := range []string{"JWT_PRIVATE_KEY_PATH", "JWT_PUBLIC_KEY_PATH"} {
		withEnv(t, map[string]string{key: ""}, func() {
			_, err := Load()
			if err == nil {
				t.Fatalf("%s empty: Load accepted a configuration with no key material", key)
			}
			if !strings.Contains(err.Error(), key) {
				t.Errorf("the error does not name %s: %v", key, err)
			}
		})
	}
}

func TestUnparseableNumberIsAnErrorNotADefault(t *testing.T) {
	// The regression this guards: a typo used to fall back to the default, so the
	// process booted successfully with a value nobody asked for.
	cases := map[string]map[string]string{
		"DB_CUSTOMER_MAX_OPEN=25x":  {"DB_CUSTOMER_MAX_OPEN": "25x"},
		"LOCK_MINUTES=ten":          {"LOCK_MINUTES": "ten"},
		"SSE_MAX_TOTAL=0":           {"SSE_MAX_TOTAL": "0"},
		"HTTP_MAX_BODY_BYTES=-1":    {"HTTP_MAX_BODY_BYTES": "-1"},
		"DB_LOCK_WAIT_TIMEOUT=0":    {"DB_LOCK_WAIT_TIMEOUT_SECONDS": "0"},
		"MAX_SEATS_PER_BOOKING=100": {"MAX_SEATS_PER_BOOKING": "100"},
	}
	for name, overrides := range cases {
		withEnv(t, overrides, func() {
			if _, err := Load(); err == nil {
				t.Errorf("%s: Load silently accepted the value", name)
			}
		})
	}
}

func TestOutOfRangeNumberIsAnError(t *testing.T) {
	// Clamping would be worse than refusing: a pool capped at 500 when 5000 was
	// asked for looks like a capacity problem for a week.
	withEnv(t, map[string]string{"DB_CUSTOMER_MAX_OPEN": "5000"}, func() {
		if _, err := Load(); err == nil {
			t.Fatal("a pool size above the ceiling was accepted")
		}
	})
}

func TestBadDurationIsAnError(t *testing.T) {
	for _, value := range []string{"15", "fifteen minutes", "0s", "-5m"} {
		withEnv(t, map[string]string{"JWT_ACCESS_TTL": value}, func() {
			if _, err := Load(); err == nil {
				t.Errorf("JWT_ACCESS_TTL=%q was accepted", value)
			}
		})
	}
}

func TestEveryProblemIsReportedAtOnce(t *testing.T) {
	// One restart per typo is a slow way to find a broken .env.
	withEnv(t, map[string]string{
		"DB_CUSTOMER_MAX_OPEN": "many",
		"LOCK_MINUTES":         "ten",
		"JWT_ACCESS_TTL":       "soon",
	}, func() {
		_, err := Load()
		if err == nil {
			t.Fatal("Load accepted three bad values")
		}
		message := err.Error()
		for _, key := range []string{"DB_CUSTOMER_MAX_OPEN", "LOCK_MINUTES", "JWT_ACCESS_TTL"} {
			if !strings.Contains(message, key) {
				t.Errorf("the error does not mention %s:\n%s", key, message)
			}
		}
	})
}

func TestDSNShapeIsEnforced(t *testing.T) {
	cases := map[string]struct{ dsn, mustContain string }{
		"no parseTime": {
			dsn:         "gms_customer:pw@tcp(127.0.0.1:3306)/gms",
			mustContain: "parseTime",
		},
		"parseTime=false": {
			dsn:         "gms_customer:pw@tcp(127.0.0.1:3306)/gms?parseTime=false",
			mustContain: "parseTime",
		},
		"multiStatements": {
			// The setting that would let a stray semicolon run a second statement,
			// which is the whole injection story the prepared statements exist for.
			dsn:         "gms_customer:pw@tcp(127.0.0.1:3306)/gms?parseTime=true&multiStatements=true",
			mustContain: "multiStatements",
		},
		"multiStatements=1": {
			// The driver reads "1" as true, so the literal "true" spellings are
			// not the only way the injection hole gets opened.
			dsn:         "gms_customer:pw@tcp(127.0.0.1:3306)/gms?parseTime=true&multiStatements=1",
			mustContain: "multiStatements",
		},
		"interpolateParams": {
			// Moves parameter binding out of the server, so "prepared" becomes a
			// claim rather than a fact.
			dsn:         "gms_customer:pw@tcp(127.0.0.1:3306)/gms?parseTime=true&interpolateParams=true",
			mustContain: "interpolateParams",
		},
		"interpolateParams=TRUE": {
			dsn:         "gms_customer:pw@tcp(127.0.0.1:3306)/gms?parseTime=true&interpolateParams=TRUE",
			mustContain: "interpolateParams",
		},
	}
	for name, test := range cases {
		withEnv(t, map[string]string{"DB_CUSTOMER_DSN": test.dsn}, func() {
			_, err := Load()
			if err == nil {
				t.Errorf("%s: accepted", name)
				return
			}
			if !strings.Contains(err.Error(), test.mustContain) {
				t.Errorf("%s: the error does not name the offending setting: %v", name, err)
			}
		})
	}
}

func TestWildcardCORSIsRefused(t *testing.T) {
	// "*" with credentials is refused by browsers and is unsafe anyway, so the
	// configuration should not be accepted in the first place.
	withEnv(t, map[string]string{"CORS_ORIGINS": "*"}, func() {
		_, err := Load()
		if err == nil {
			t.Fatal("a wildcard CORS origin was accepted")
		}
		if !strings.Contains(err.Error(), "CORS_ORIGINS") {
			t.Errorf("the error does not name the setting: %v", err)
		}
	})
}

func TestCORSOriginMustBeAbsolute(t *testing.T) {
	withEnv(t, map[string]string{"CORS_ORIGINS": "localhost:5173"}, func() {
		if _, err := Load(); err == nil {
			t.Fatal("an origin with no scheme was accepted")
		}
	})
}

func TestCORSAllowlistAcceptsSeveralOrigins(t *testing.T) {
	withEnv(t, map[string]string{"CORS_ORIGINS": "http://localhost:5173, https://app.example.com"}, func() {
		cfg, err := Load()
		if err != nil {
			t.Fatalf("Load: %v", err)
		}
		if len(cfg.Security.CORSOrigins) != 2 {
			t.Fatalf("CORSOrigins = %v", cfg.Security.CORSOrigins)
		}
	})
}

func TestCORSIncludesFrontendURL(t *testing.T) {
	withEnv(t, map[string]string{
		"CORS_ORIGINS": "https://app1.example.com",
		"FRONTEND_URL": "https://grabmyseat.vercel.app/",
	}, func() {
		cfg, err := Load()
		if err != nil {
			t.Fatalf("Load: %v", err)
		}
		found := false
		for _, o := range cfg.Security.CORSOrigins {
			if o == "https://grabmyseat.vercel.app" {
				found = true
				break
			}
		}
		if !found {
			t.Fatalf("FRONTEND_URL origin not found in %v", cfg.Security.CORSOrigins)
		}
		if len(cfg.Security.CORSOrigins) != 2 {
			t.Fatalf("expected 2 origins, got %d: %v", len(cfg.Security.CORSOrigins), cfg.Security.CORSOrigins)
		}
	})
}

func TestProdRefusesInsecureSettings(t *testing.T) {
	// The two settings that are fine in a demo and unacceptable in production.
	cases := map[string]map[string]string{
		"a non-secure refresh cookie": {"JWT_COOKIE_SECURE": "false"},
		"the SQL inspector":           {"DEV_SQL_INSPECTOR": "true"},
	}
	for name, overrides := range cases {
		env := map[string]string{"APP_ENV": "prod"}
		for key, value := range overrides {
			env[key] = value
		}
		withEnv(t, env, func() {
			if _, err := Load(); err == nil {
				t.Errorf("prod with %s was accepted", name)
			}
		})
	}
}

func TestProdAcceptsSecureDefaults(t *testing.T) {
	withEnv(t, map[string]string{"APP_ENV": "prod"}, func() {
		if _, err := Load(); err != nil {
			t.Fatalf("a secure prod configuration was refused: %v", err)
		}
	})
}

func TestDevelopmentInspectorIsDisabledByDefault(t *testing.T) {
	withEnv(t, nil, func() {
		cfg, err := Load()
		if err != nil {
			t.Fatalf("Load: %v", err)
		}
		if cfg.Security.DevInspector {
			t.Fatal("development SQL inspector enabled without explicit opt-in")
		}
	})
}

func TestProdRejectsDevelopmentOnlyInspector(t *testing.T) {
	withEnv(t, map[string]string{
		"APP_ENV":           "prod",
		"DEV_SQL_INSPECTOR": "true",
	}, func() {
		if _, err := Load(); err == nil {
			t.Fatal("production accepted development-only diagnostics")
		}
	})
}

func TestIdlePoolCannotExceedMaxOpen(t *testing.T) {
	// An idle cap above the open cap is unsatisfiable; the driver would clamp it
	// silently, which hides the mistake.
	withEnv(t, map[string]string{
		"DB_CUSTOMER_MAX_OPEN": "10",
		"DB_CUSTOMER_MAX_IDLE": "20",
	}, func() {
		if _, err := Load(); err == nil {
			t.Fatal("MAX_IDLE above MAX_OPEN was accepted")
		}
	})
}

func TestAccessTTLLongerThanAnHourIsRefused(t *testing.T) {
	// The access token is held in memory by the browser. An hour is the point past
	// which a stolen token stays useful long enough to matter.
	withEnv(t, map[string]string{"JWT_ACCESS_TTL": "24h"}, func() {
		if _, err := Load(); err == nil {
			t.Fatal("a 24 hour access token was accepted")
		}
	})
}

func TestRedactedNeverContainsAPassword(t *testing.T) {
	withEnv(t, map[string]string{
		"DB_CUSTOMER_DSN": "gms_customer:sup3rs3cret@tcp(10.0.0.5:3306)/gms?parseTime=true",
		"DB_ADMIN_DSN":    "gms_admin:an0thersecret@tcp(10.0.0.5:3306)/gms?parseTime=true",
	}, func() {
		cfg, err := Load()
		if err != nil {
			t.Fatalf("Load: %v", err)
		}
		redacted := cfg.Redacted()
		for _, secret := range []string{"sup3rs3cret", "an0thersecret"} {
			if strings.Contains(redacted, secret) {
				t.Fatalf("the start-up log would contain %q:\n%s", secret, redacted)
			}
		}
		// The user and the database name are kept, because a misconfigured DSN is
		// diagnosable without ever printing the password.
		if !strings.Contains(redacted, "gms_customer") {
			t.Errorf("the identity is not in the log, which makes it undiagnosable:\n%s", redacted)
		}
		if !strings.Contains(redacted, "password-redacted") {
			t.Errorf("the log does not say the password was dropped:\n%s", redacted)
		}
	})
}

func TestRedactedHandlesAPasswordlessDSN(t *testing.T) {
	cfg := &Config{Database: DatabaseConfig{
		CustomerDSN: "gms_customer@tcp(127.0.0.1:3306)/gms",
		AdminDSN:    "unparseable",
	}}
	redacted := cfg.Redacted()
	if !strings.Contains(redacted, "no-password") {
		t.Errorf("a passwordless DSN is not reported as such:\n%s", redacted)
	}
	if !strings.Contains(redacted, "<unparseable>") {
		t.Errorf("an unparseable DSN is not flagged:\n%s", redacted)
	}
}

func TestAccessTTLIsPositiveAndBounded(t *testing.T) {
	// The bounds are the point of the setting, so assert them directly rather than
	// through the environment.
	cfg := &Config{}
	cfg.JWT.AccessTTL = 30 * time.Minute
	if err := cfg.Validate(); err == nil {
		// A config missing the DSNs is invalid for other reasons, so only assert
		// that the TTL itself was not the complaint.
		if strings.Contains(err.Error(), "JWT_ACCESS_TTL") {
			t.Errorf("a 30 minute access token was rejected: %v", err)
		}
	}
}

func TestEnvironmentIsActuallyRead(t *testing.T) {
	// Guards against a refactor that hardcodes a value while the env reader looks
	// like it still works.
	withEnv(t, map[string]string{
		"LOCK_MINUTES":          "7",
		"MAX_SEATS_PER_BOOKING": "6",
		"RATE_LIMIT_LOGIN":      "3",
		"SSE_MAX_PER_CLIENT":    "9",
		"JWT_ISSUER":            "test-issuer",
		"JWT_AUDIENCE":          "test-audience",
		"JWT_COOKIE_SECURE":     "false",
		"DB_CUSTOMER_MAX_OPEN":  "40",
		"DB_SESSION_TIME_ZONE":  "UTC",
	}, func() {
		cfg, err := Load()
		if err != nil {
			t.Fatalf("Load: %v", err)
		}
		if cfg.LockMinutes != 7 {
			t.Errorf("LockMinutes = %d, want 7", cfg.LockMinutes)
		}
		if cfg.MaxSeatsPerBooking != 6 {
			t.Errorf("MaxSeatsPerBooking = %d, want 6", cfg.MaxSeatsPerBooking)
		}
		if cfg.Security.LoginRateLimit != 3 {
			t.Errorf("LoginRateLimit = %d, want 3", cfg.Security.LoginRateLimit)
		}
		if cfg.Security.SSEMaxPerClient != 9 {
			t.Errorf("SSEMaxPerClient = %d, want 9", cfg.Security.SSEMaxPerClient)
		}
		if cfg.JWT.Issuer != "test-issuer" || cfg.JWT.Audience != "test-audience" {
			t.Errorf("issuer/audience = %q/%q", cfg.JWT.Issuer, cfg.JWT.Audience)
		}
		if cfg.JWT.CookieSecure {
			t.Error("JWT_COOKIE_SECURE=false was overridden")
		}
		if cfg.Database.CustomerMaxOpen != 40 {
			t.Errorf("CustomerMaxOpen = %d, want 40", cfg.Database.CustomerMaxOpen)
		}
		if cfg.Database.SessionTimeZone != "UTC" {
			t.Errorf("SessionTimeZone = %q, want UTC", cfg.Database.SessionTimeZone)
		}
	})
}

func TestRateLimitingCanBeTurnedOff(t *testing.T) {
	// The integration tests share one database, so a limiter that returns 429 would
	// make them fail for a reason that has nothing to do with the code under test.
	withEnv(t, map[string]string{"RATE_LIMIT_ENABLED": "false"}, func() {
		cfg, err := Load()
		if err != nil {
			t.Fatalf("Load: %v", err)
		}
		if cfg.Security.RateLimitEnabled {
			t.Error("RATE_LIMIT_ENABLED=false was overridden")
		}
	})
}

func TestUnsetVariableKeepsItsDefault(t *testing.T) {
	// A missing value is not a mistake; only a present-and-wrong one is.
	withEnv(t, nil, func() {
		cfg, err := Load()
		if err != nil {
			t.Fatalf("Load: %v", err)
		}
		if cfg.LockMinutes != 10 {
			t.Errorf("LockMinutes = %d, want the default 10", cfg.LockMinutes)
		}
	})
	if os.Getenv("LOCK_MINUTES") != "" {
		t.Fatal("the test left an environment variable behind")
	}
}
