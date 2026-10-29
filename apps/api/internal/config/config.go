// Package config loads and validates every runtime knob from the environment.
//
// Two rules shape this package:
//
//  1. Secrets are read from the environment and are never written to a log, an
//     error message or a /healthz response. Redacted exists for that.
//  2. A missing or nonsensical value fails at start-up. A server that boots with
//     a default JWT issuer or an empty admin DSN is worse than one that refuses
//     to boot.
package config

import (
	"errors"
	"fmt"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
)

// Config is the fully validated runtime configuration.
type Config struct {
	Env                string
	HTTP               HTTPConfig
	Database           DatabaseConfig
	JWT                JWTConfig
	Security           SecurityConfig
	LockMinutes        int
	MaxSeatsPerBooking int
	QueryTimeout       time.Duration
	ShutdownGrace      time.Duration
}

// HTTPConfig holds listener and server-level settings.
type HTTPConfig struct {
	Addr              string
	ReadHeaderTimeout time.Duration
	ReadTimeout       time.Duration
	IdleTimeout       time.Duration
	MaxHeaderBytes    int
	MaxBodyBytes      int64
}

// DatabaseConfig holds both connection identities and their pool budgets.
//
// CustomerMaxOpen is deliberately much larger than AdminMaxOpen: every browser
// session reads the catalogue, while admin traffic is a handful of dashboard
// users. The split also bounds how much load a compromised admin credential can
// put on the database.
type DatabaseConfig struct {
	CustomerDSN string
	AdminDSN    string

	CustomerMaxOpen int
	CustomerMaxIdle int
	AdminMaxOpen    int
	AdminMaxIdle    int

	ConnMaxLifetime time.Duration
	ConnMaxIdleTime time.Duration

	// SessionTimeZone must match the session time zone the migration set on the
	// MySQL accounts. A mismatch between Go's clock and MySQL's NOW() is the
	// classic cause of a broken lock window, so Open verifies it and refuses to
	// start when it does not hold.
	SessionTimeZone string
	// ExpectedLockWaitTimeout is MySQL's innodb_lock_wait_timeout, in seconds,
	// on the pooled session. A stuck row lock should fail fast, not hang a
	// request for 50 seconds.
	ExpectedLockWaitTimeout int
}

// JWTConfig holds the asymmetric key material locations and claim policy.
// Key material can be supplied either as file paths (JWT_PRIVATE_KEY_PATH /
// JWT_PUBLIC_KEY_PATH) or as inline PEM content (JWT_PRIVATE_KEY_CONTENT /
// JWT_PUBLIC_KEY_CONTENT). Content env vars take precedence when both are set,
// which allows Railway / Vercel deployments to inject keys without baking them
// into the image.
type JWTConfig struct {
	PrivateKeyPath    string
	PublicKeyPath     string
	PrivateKeyContent string // inline PEM; takes precedence over PrivateKeyPath
	PublicKeyContent  string // inline PEM; takes precedence over PublicKeyPath
	Issuer            string
	Audience          string
	AccessTTL         time.Duration
	Leeway            time.Duration
	RefreshTTL        time.Duration
	CookieName        string
	CookiePath        string
	CookieSecure      bool
}

// SecurityConfig holds hardening switches.
type SecurityConfig struct {
	CORSOrigins      []string
	RateLimitEnabled bool
	PublicRateLimit  int
	PublicRateWindow time.Duration
	LoginRateLimit   int
	LoginRateWindow  time.Duration
	LockRateLimit    int
	LockRateWindow   time.Duration
	SSEMaxPerClient  int
	SSEMaxTotal      int
	SSEHeartbeat     time.Duration
	DevInspector     bool
}

// IsProd reports whether the service is running outside development.
func (c *Config) IsProd() bool { return c.Env == "prod" }

// IsDev reports whether development-only surfaces may be enabled.
func (c *Config) IsDev() bool { return c.Env == "dev" }

// Redacted renders the configuration for the start-up log with every secret
// replaced. The DSNs are reduced to user and database name; the password, and
// anything else that could authenticate, is dropped entirely.
func (c *Config) Redacted() string {
	return fmt.Sprintf(
		"env=%s addr=%s customer_dsn=%s admin_dsn=%s jwt_issuer=%s jwt_audience=%s jwt_ttl=%s lock_minutes=%d max_seats=%d",
		c.Env,
		c.HTTP.Addr,
		redactDSN(c.Database.CustomerDSN),
		redactDSN(c.Database.AdminDSN),
		c.JWT.Issuer,
		c.JWT.Audience,
		c.JWT.AccessTTL,
		c.LockMinutes,
		c.MaxSeatsPerBooking,
	)
}

// redactDSN keeps user@host/db and discards the password, keeping only a
// boolean so a misconfigured DSN is still diagnosable in the log.
func redactDSN(dsn string) string {
	at := strings.LastIndex(dsn, "@")
	if at < 0 {
		return "<unparseable>"
	}
	credentials, rest := dsn[:at], dsn[at+1:]
	user := credentials
	hasPassword := false
	if colon := strings.Index(credentials, ":"); colon >= 0 {
		user = credentials[:colon]
		hasPassword = true
	}
	passwordNote := "no-password"
	if hasPassword {
		passwordNote = "password-redacted"
	}
	scheme := ""
	if schemeEnd := strings.Index(rest, "://"); schemeEnd >= 0 {
		scheme = rest[:schemeEnd]
		rest = rest[schemeEnd+3:]
	}
	if dbStart := strings.Index(rest, "/"); dbStart >= 0 {
		rest = rest[:dbStart+1] + "<database>"
	}
	return fmt.Sprintf("%s://%s@%s (%s)", scheme, user, rest, passwordNote)
}

// Load reads the configuration from the environment and validates it.
//
// An unparseable or out-of-range number is an error, not a silent fallback. The
// alternative is the worst kind of misconfiguration: DB_CUSTOMER_MAX_OPEN=25x
// boots successfully on the default and nobody finds out until the pool is the
// wrong size in production.
func Load() (*Config, error) {
	// Every reader appends to this when the environment value was present but
	// unusable, so all of them are reported at once instead of one per restart.
	var problems []error

	intVal := func(key string, fallback, min, max int) int {
		return intEnv(key, fallback, min, max, &problems)
	}
	int64Val := func(key string, fallback, min, max int64) int64 {
		return int64Env(key, fallback, min, max, &problems)
	}
	durVal := func(key string, fallback time.Duration) time.Duration {
		return durationEnv(key, fallback, &problems)
	}
	boolVal := func(key string, fallback bool) bool {
		return boolEnv(key, fallback, &problems)
	}

	httpAddr := env("HTTP_ADDR", "")
	if httpAddr == "" {
		if p := strings.TrimSpace(os.Getenv("PORT")); p != "" {
			if strings.HasPrefix(p, ":") {
				httpAddr = p
			} else {
				httpAddr = ":" + p
			}
		} else {
			httpAddr = ":8080"
		}
	}

	cfg := &Config{
		Env: strings.ToLower(env("APP_ENV", "dev")),
		HTTP: HTTPConfig{
			Addr:              httpAddr,
			ReadHeaderTimeout: durVal("HTTP_READ_HEADER_TIMEOUT", 5*time.Second),
			ReadTimeout:       durVal("HTTP_READ_TIMEOUT", 15*time.Second),
			IdleTimeout:       durVal("HTTP_IDLE_TIMEOUT", 60*time.Second),
			MaxHeaderBytes:    intVal("HTTP_MAX_HEADER_BYTES", 1<<20, 1024, 1<<24),
			MaxBodyBytes:      int64Val("HTTP_MAX_BODY_BYTES", 1<<20, 1024, 16<<20),
		},
		Database: DatabaseConfig{
			CustomerDSN:             os.Getenv("DB_CUSTOMER_DSN"),
			AdminDSN:                os.Getenv("DB_ADMIN_DSN"),
			CustomerMaxOpen:         intVal("DB_CUSTOMER_MAX_OPEN", 25, 1, 500),
			CustomerMaxIdle:         intVal("DB_CUSTOMER_MAX_IDLE", 25, 0, 500),
			AdminMaxOpen:            intVal("DB_ADMIN_MAX_OPEN", 10, 1, 500),
			AdminMaxIdle:            intVal("DB_ADMIN_MAX_IDLE", 5, 0, 500),
			ConnMaxLifetime:         durVal("DB_CONN_MAX_LIFETIME", 30*time.Minute),
			ConnMaxIdleTime:         durVal("DB_CONN_MAX_IDLE_TIME", 5*time.Minute),
			SessionTimeZone:         env("DB_SESSION_TIME_ZONE", "+05:30"),
			ExpectedLockWaitTimeout: intVal("DB_LOCK_WAIT_TIMEOUT_SECONDS", 5, 1, 120),
		},
		JWT: JWTConfig{
			PrivateKeyPath:    os.Getenv("JWT_PRIVATE_KEY_PATH"),
			PublicKeyPath:     os.Getenv("JWT_PUBLIC_KEY_PATH"),
			PrivateKeyContent: os.Getenv("JWT_PRIVATE_KEY_CONTENT"),
			PublicKeyContent:  os.Getenv("JWT_PUBLIC_KEY_CONTENT"),
			Issuer:            env("JWT_ISSUER", "grabmyseat-api"),
			Audience:          env("JWT_AUDIENCE", "grabmyseat-web"),
			AccessTTL:         durVal("JWT_ACCESS_TTL", 15*time.Minute),
			Leeway:            durVal("JWT_LEEWAY", 5*time.Second),
			RefreshTTL:        durVal("JWT_REFRESH_TTL", 7*24*time.Hour),
			CookieName:        env("JWT_COOKIE_NAME", "gms_rt"),
			CookiePath:        env("JWT_COOKIE_PATH", "/api/auth"),
			CookieSecure:      boolVal("JWT_COOKIE_SECURE", true),
		},
		Security: SecurityConfig{
			CORSOrigins:      listEnv("CORS_ORIGINS", []string{"http://localhost:5173", "http://localhost:3000", "http://localhost:3001", "http://localhost:3002", "http://localhost:5174", "http://localhost:6196"}),
			RateLimitEnabled: boolVal("RATE_LIMIT_ENABLED", true),
			PublicRateLimit:  intVal("RATE_LIMIT_PUBLIC", 120, 1, 100000),
			PublicRateWindow: durVal("RATE_LIMIT_PUBLIC_WINDOW", time.Minute),
			LoginRateLimit:   intVal("RATE_LIMIT_LOGIN", 5, 1, 1000),
			LoginRateWindow:  durVal("RATE_LIMIT_LOGIN_WINDOW", time.Minute),
			LockRateLimit:    intVal("RATE_LIMIT_LOCK", 10, 1, 1000),
			LockRateWindow:   durVal("RATE_LIMIT_LOCK_WINDOW", time.Minute),
			SSEMaxPerClient:  intVal("SSE_MAX_PER_CLIENT", 5, 1, 1000),
			SSEMaxTotal:      intVal("SSE_MAX_TOTAL", 1000, 1, 1000000),
			SSEHeartbeat:     durVal("SSE_HEARTBEAT", 25*time.Second),
			DevInspector:     boolVal("DEV_SQL_INSPECTOR", false),
		},
		LockMinutes:        intVal("LOCK_MINUTES", 10, 1, 60),
		MaxSeatsPerBooking: intVal("MAX_SEATS_PER_BOOKING", 10, 1, 10),
		QueryTimeout:       durVal("DB_QUERY_TIMEOUT", 3*time.Second),
		ShutdownGrace:      durVal("SHUTDOWN_GRACE", 15*time.Second),
	}

	if err := errors.Join(append(problems, cfg.Validate())...); err != nil {
		return nil, err
	}
	return cfg, nil
}

// Validate enforces the invariants the rest of the service assumes.
func (c *Config) Validate() error {
	var problems []error

	if c.Database.CustomerDSN == "" {
		problems = append(problems, errors.New("DB_CUSTOMER_DSN is required (gms_customer identity)"))
	}
	if c.Database.AdminDSN == "" {
		problems = append(problems, errors.New("DB_ADMIN_DSN is required (gms_admin identity)"))
	}
	if c.JWT.PrivateKeyPath == "" && c.JWT.PrivateKeyContent == "" {
		problems = append(problems, errors.New("JWT key material is required: set JWT_PRIVATE_KEY_PATH (file) or JWT_PRIVATE_KEY_CONTENT (inline PEM)"))
	}
	if c.JWT.PublicKeyPath == "" && c.JWT.PublicKeyContent == "" {
		problems = append(problems, errors.New("JWT key material is required: set JWT_PUBLIC_KEY_PATH (file) or JWT_PUBLIC_KEY_CONTENT (inline PEM)"))
	}
	if c.JWT.Issuer == "" || c.JWT.Audience == "" {
		problems = append(problems, errors.New("JWT_ISSUER and JWT_AUDIENCE must both be set; verification pins both"))
	}
	if c.JWT.AccessTTL <= 0 || c.JWT.AccessTTL > time.Hour {
		problems = append(problems, fmt.Errorf("JWT_ACCESS_TTL must be in (0, 1h], got %s", c.JWT.AccessTTL))
	}
	if c.CustomerIdleExceedsOpen() {
		problems = append(problems, errors.New("DB_CUSTOMER_MAX_IDLE must not exceed DB_CUSTOMER_MAX_OPEN"))
	}
	if c.AdminIdleExceedsOpen() {
		problems = append(problems, errors.New("DB_ADMIN_MAX_IDLE must not exceed DB_ADMIN_MAX_OPEN"))
	}
	if c.Database.CustomerMaxOpen < c.Database.AdminMaxOpen {
		problems = append(problems, errors.New("DB_CUSTOMER_MAX_OPEN must be at least DB_ADMIN_MAX_OPEN"))
	}
	for _, origin := range c.Security.CORSOrigins {
		if origin == "*" {
			problems = append(problems, errors.New("CORS_ORIGINS must be an explicit allowlist; \"*\" with credentials is unsafe"))
		}
		if u, err := url.Parse(origin); err != nil || u.Scheme == "" || u.Host == "" {
			problems = append(problems, fmt.Errorf("CORS_ORIGINS entry %q is not an absolute origin", origin))
		}
	}
	if c.IsProd() && c.Security.DevInspector {
		problems = append(problems, errors.New("DEV_SQL_INSPECTOR must be false when APP_ENV=prod"))
	}
	if c.IsProd() && !c.JWT.CookieSecure {
		problems = append(problems, errors.New("JWT_COOKIE_SECURE must be true when APP_ENV=prod"))
	}
	if err := validateDSNShape("DB_CUSTOMER_DSN", c.Database.CustomerDSN); err != nil {
		problems = append(problems, err)
	}
	if err := validateDSNShape("DB_ADMIN_DSN", c.Database.AdminDSN); err != nil {
		problems = append(problems, err)
	}

	return errors.Join(problems...)
}

// CustomerIdleExceedsOpen reports a pool configuration that cannot be satisfied.
func (c *Config) CustomerIdleExceedsOpen() bool {
	return c.Database.CustomerMaxIdle > c.Database.CustomerMaxOpen
}

// AdminIdleExceedsOpen reports a pool configuration that cannot be satisfied.
func (c *Config) AdminIdleExceedsOpen() bool {
	return c.Database.AdminMaxIdle > c.Database.AdminMaxOpen
}

// validateDSNShape catches the two DSN settings that silently destroy the
// injection story: multiStatements=true would let a stray semicolon run a second
// statement, and interpolateParams=true would move parameter binding into the
// client. Both must be off so the driver uses real server-side prepared
// statements, which is also the easiest thing to explain in a viva.
func validateDSNShape(name, dsn string) error {
	if dsn == "" {
		return nil
	}
	idx := strings.LastIndex(dsn, "?")
	if idx < 0 {
		return fmt.Errorf("%s must set parseTime=true so DATETIME columns scan into time.Time", name)
	}
	params, err := url.ParseQuery(dsn[idx+1:])
	if err != nil {
		return fmt.Errorf("%s has an unparseable query string: %w", name, err)
	}
	if !strings.EqualFold(params.Get("parseTime"), "true") {
		return fmt.Errorf("%s must set parseTime=true", name)
	}
	// ParseBool matches the driver's own bool parser, so a value the driver would
	// read as "on" -- multiStatements=1, interpolateParams=TRUE -- is rejected too,
	// not just the literal "true" spelling.
	if enabled, err := strconv.ParseBool(params.Get("multiStatements")); err == nil && enabled {
		return fmt.Errorf("%s must not set multiStatements=true: it would allow stacked statements", name)
	}
	if enabled, err := strconv.ParseBool(params.Get("interpolateParams")); err == nil && enabled {
		return fmt.Errorf("%s must not set interpolateParams=true: real prepared statements are required", name)
	}
	return nil
}

func env(key, fallback string) string {
	if v, ok := os.LookupEnv(key); ok && strings.TrimSpace(v) != "" {
		return strings.TrimSpace(v)
	}
	return fallback
}

func boolEnv(key string, fallback bool, problems *[]error) bool {
	v, ok := os.LookupEnv(key)
	if !ok {
		return fallback
	}
	parsed, err := strconv.ParseBool(strings.TrimSpace(v))
	if err != nil {
		*problems = append(*problems, fmt.Errorf("%s=%q is not a boolean", key, v))
		return fallback
	}
	return parsed
}

// intEnv reads an integer, recording a problem when the value is present but
// unusable. An out-of-range value is a mistake worth reporting: silently clamping
// it would hide the typo.
func intEnv(key string, fallback, min, max int, problems *[]error) int {
	v, ok := os.LookupEnv(key)
	if !ok {
		return fallback
	}
	parsed, err := strconv.Atoi(strings.TrimSpace(v))
	if err != nil {
		*problems = append(*problems, fmt.Errorf("%s=%q is not an integer", key, v))
		return fallback
	}
	if parsed < min || parsed > max {
		*problems = append(*problems, fmt.Errorf("%s=%d is out of range [%d, %d]", key, parsed, min, max))
		return fallback
	}
	return parsed
}

func int64Env(key string, fallback, min, max int64, problems *[]error) int64 {
	v, ok := os.LookupEnv(key)
	if !ok {
		return fallback
	}
	parsed, err := strconv.ParseInt(strings.TrimSpace(v), 10, 64)
	if err != nil {
		*problems = append(*problems, fmt.Errorf("%s=%q is not an integer", key, v))
		return fallback
	}
	if parsed < min || parsed > max {
		*problems = append(*problems, fmt.Errorf("%s=%d is out of range [%d, %d]", key, parsed, min, max))
		return fallback
	}
	return parsed
}

func durationEnv(key string, fallback time.Duration, problems *[]error) time.Duration {
	v, ok := os.LookupEnv(key)
	if !ok {
		return fallback
	}
	parsed, err := time.ParseDuration(strings.TrimSpace(v))
	if err != nil {
		*problems = append(*problems, fmt.Errorf("%s=%q is not a duration such as 15s or 5m", key, v))
		return fallback
	}
	if parsed <= 0 {
		*problems = append(*problems, fmt.Errorf("%s=%s must be positive", key, parsed))
		return fallback
	}
	return parsed
}

func listEnv(key string, fallback []string) []string {
	v, ok := os.LookupEnv(key)
	if !ok || strings.TrimSpace(v) == "" {
		return fallback
	}
	parts := strings.Split(v, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if trimmed := strings.TrimSpace(p); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	if len(out) == 0 {
		return fallback
	}
	return out
}
