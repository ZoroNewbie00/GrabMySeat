// Package database owns the two MySQL connection identities and the role-based
// pool selection that is the backbone of the project's least-privilege story.
//
// There are exactly two pools and they are never interchangeable:
//
//	gms_customer  views + EXECUTE on DEFINER procedures, no base-table writes
//	gms_admin     catalogue DML + read-only history, no DDL
//
// The only function that hands out a pool for a live request is PoolFor, and it
// reads the role from a verified JWT. It returns the admin pool only for
// RoleAdmin and returns an error for every other input, including an absent
// principal. There is no code path that falls back to the admin pool.
package database

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/grabmyseat/backend/internal/config"
	"github.com/grabmyseat/backend/internal/models"

	_ "github.com/go-sql-driver/mysql"
	"github.com/jmoiron/sqlx"
)

// Errors returned by pool selection.
var (
	// ErrNoPrincipal means no verified token reached the database layer. Any
	// authenticated route that lands here has a wiring bug.
	ErrNoPrincipal = errors.New("database: request has no verified principal")

	// ErrUnknownRole means the role claim was present but not a member of the
	// closed set. It is never coerced to a default role.
	ErrUnknownRole = errors.New("database: principal carries an unknown role")
)

// Pools holds both connection pools for the process lifetime.
type Pools struct {
	customer *sqlx.DB
	admin    *sqlx.DB
	log      *slog.Logger
}

// Open dials both identities and verifies the session settings the lock window
// depends on. It fails loudly rather than returning a half-usable handle: a
// server that accepted the admin DSN but not the customer DSN would silently
// serve every request with the wrong privileges.
func Open(ctx context.Context, cfg config.DatabaseConfig, log *slog.Logger) (*Pools, error) {
	if log == nil {
		log = slog.Default()
	}

	customer, err := open(ctx, "gms_customer", cfg.CustomerDSN, cfg.CustomerMaxOpen, cfg.CustomerMaxIdle, cfg)
	if err != nil {
		return nil, err
	}

	admin, err := open(ctx, "gms_admin", cfg.AdminDSN, cfg.AdminMaxOpen, cfg.AdminMaxIdle, cfg)
	if err != nil {
		_ = customer.Close()
		return nil, err
	}

	return &Pools{customer: customer, admin: admin, log: log}, nil
}

func open(ctx context.Context, identity, dsn string, maxOpen, maxIdle int, cfg config.DatabaseConfig) (*sqlx.DB, error) {
	db, err := sqlx.Open("mysql", dsn)
	if err != nil {
		return nil, fmt.Errorf("database: open %s pool: %w", identity, err)
	}

	db.SetMaxOpenConns(maxOpen)
	db.SetMaxIdleConns(maxIdle)
	db.SetConnMaxLifetime(cfg.ConnMaxLifetime)
	db.SetConnMaxIdleTime(cfg.ConnMaxIdleTime)

	pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	if err := db.PingContext(pingCtx); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("database: ping %s pool: %w", identity, err)
	}

	// The session time zone and lock-wait timeout are part of the lock-window
	// contract: if they differ from what the migration configured, expiry maths
	// is wrong. Detect that now, not during a demo.
	if err := verifySessionSettings(pingCtx, db, identity, cfg); err != nil {
		_ = db.Close()
		return nil, err
	}

	return db, nil
}

// sessionSettings is the subset of @@variables the service depends on.
type sessionSettings struct {
	TimeZone        sql.NullString
	InnodbLockWait  sql.NullInt64
	SQLMode         sql.NullString
	Version         sql.NullString
	TransactionIsol sql.NullString
}

// verifySessionSettings reads the session state of a freshly dialled connection
// and fails when it contradicts the configuration.
func verifySessionSettings(ctx context.Context, db *sqlx.DB, identity string, cfg config.DatabaseConfig) error {
	var s sessionSettings
	err := db.QueryRowxContext(ctx,
		`SELECT @@session.time_zone, @@innodb_lock_wait_timeout, @@session.sql_mode, @@version, @@session.transaction_isolation`,
	).Scan(&s.TimeZone, &s.InnodbLockWait, &s.SQLMode, &s.Version, &s.TransactionIsol)
	if err != nil {
		return fmt.Errorf("database: read session settings for %s: %w", identity, err)
	}

	if want := strings.TrimSpace(cfg.SessionTimeZone); !s.TimeZone.Valid || strings.TrimSpace(s.TimeZone.String) != want {
		return fmt.Errorf(
			"database: %s session time_zone is %q, want %q; lock expiry compares MySQL NOW() against DATETIME columns, so the session zone must match",
			identity, s.TimeZone.String, want,
		)
	}
	if s.InnodbLockWait.Valid && int(s.InnodbLockWait.Int64) != cfg.ExpectedLockWaitTimeout {
		return fmt.Errorf(
			"database: %s innodb_lock_wait_timeout is %d, want %d; set it on the MySQL account or in the DSN",
			identity, s.InnodbLockWait.Int64, cfg.ExpectedLockWaitTimeout,
		)
	}
	if !hasStrictMode(s.SQLMode.String) {
		return fmt.Errorf("database: %s sql_mode is %q; strict mode must stay on", identity, s.SQLMode.String)
	}

	slog.Default().Info("database session verified",
		"identity", identity,
		"time_zone", s.TimeZone.String,
		"innodb_lock_wait_timeout", s.InnodbLockWait.Int64,
		"transaction_isolation", s.TransactionIsol.String,
		"mysql_version", s.Version.String,
	)
	return nil
}

// hasStrictMode reports whether the session has at least one STRICT_* mode. The
// strict modes are what turn an out-of-range or truncated value into an error
// instead of a silent write, so relaxing them is forbidden.
func hasStrictMode(sqlMode string) bool {
	return strings.Contains(sqlMode, "STRICT_TRANS_TABLES") || strings.Contains(sqlMode, "STRICT_ALL_TABLES")
}

// PoolFor returns the pool authorised for the principal carried on ctx.
//
// This is the single role-to-pool mapping in the codebase. The order of the
// switch matters: the admin pool is returned for RoleAdmin and for nothing else,
// so an unknown or forged role produces an error instead of elevated access.
func (p *Pools) PoolFor(ctx context.Context) (*sqlx.DB, error) {
	principal, ok := models.PrincipalFrom(ctx)
	if !ok {
		return nil, ErrNoPrincipal
	}
	return p.poolForRole(principal.Role)
}

// poolForRole is the role switch itself, split out so it can be tested and
// reused by the repository layer's defence-in-depth guard.
func (p *Pools) poolForRole(role models.Role) (*sqlx.DB, error) {
	switch {
	case role == models.RoleAdmin:
		return p.admin, nil
	case role == models.RoleCustomer:
		return p.customer, nil
	default:
		return nil, fmt.Errorf("%w: %q", ErrUnknownRole, string(role))
	}
}

// RoleFor reports the role of the principal on ctx.
func (p *Pools) RoleFor(ctx context.Context) (models.Role, error) {
	principal, ok := models.PrincipalFrom(ctx)
	if !ok {
		return "", ErrNoPrincipal
	}
	if !principal.Role.Valid() {
		return "", fmt.Errorf("%w: %q", ErrUnknownRole, string(principal.Role))
	}
	return principal.Role, nil
}

// CustomerPool returns the customer identity directly.
//
// It exists for one situation only: authentication, where the caller has no
// token yet and therefore no role. Login and register must run on the customer
// pool because customer_role has no SELECT on users — the whole point is that
// authentication happens through sp_get_user_for_login and sp_register_user.
//
// Every authenticated request goes through PoolFor instead. If you find yourself
// reaching for CustomerPool from a handler, you are probably writing an IDOR.
func (p *Pools) CustomerPool() *sqlx.DB { return p.customer }

// AdminPool returns the admin identity.
//
// It is exported for the start-up wiring in cmd/api only. Handlers must not call
// it: they must go through PoolFor so the role claim stays the single source of
// truth.
func (p *Pools) AdminPool() *sqlx.DB { return p.admin }

// IsAdminPool reports whether db is the admin pool, used by tests that assert
// the wiring never crosses over.
func (p *Pools) IsAdminPool(db *sqlx.DB) bool { return db == p.admin }

// Ping checks both identities. Used by /readyz.
func (p *Pools) Ping(ctx context.Context) error {
	if err := p.customer.PingContext(ctx); err != nil {
		return fmt.Errorf("customer pool: %w", err)
	}
	if err := p.admin.PingContext(ctx); err != nil {
		return fmt.Errorf("admin pool: %w", err)
	}
	return nil
}

// Stats reports pool occupancy for the readiness payload.
func (p *Pools) Stats() map[string]map[string]int64 {
	return map[string]map[string]int64{
		"customer": poolStats(p.customer.Stats()),
		"admin":    poolStats(p.admin.Stats()),
	}
}

// poolStats flattens sql.DBStats for a log line.
//
// A non-zero WaitCount with a rising WaitDuration is the signal that MaxOpen is
// too low for the traffic; surfacing it is more useful than a 500 later.
func poolStats(s sql.DBStats) map[string]int64 {
	return map[string]int64{
		"open_connections": int64(s.OpenConnections),
		"in_use":           int64(s.InUse),
		"idle":             int64(s.Idle),
		"wait_count":       s.WaitCount,
		"wait_duration_ms": s.WaitDuration.Milliseconds(),
	}
}

// Close releases both pools.
func (p *Pools) Close() error {
	customerErr := p.customer.Close()
	adminErr := p.admin.Close()
	return errors.Join(customerErr, adminErr)
}
