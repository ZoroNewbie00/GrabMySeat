package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jmoiron/sqlx"

	"github.com/grabmyseat/backend/internal/models"
)

// ErrAdminRequired is returned when a repository bound to the admin identity is
// reached from a request whose verified role is not ADMIN.
//
// This is the third layer of the same rule. The first is the route group, the
// second is database.PoolFor choosing the pool from the role claim, and this is
// the repository refusing to run at all. Three independent layers means a mistake
// in one of them — a forgotten middleware, a wrong pool variable — is caught by
// the next.
var ErrAdminRequired = errors.New("repository: this operation requires the ADMIN role")

// AdminRepo runs statements on the gms_admin identity.
//
// Constructed only from the pool database.Pools returned for RoleAdmin.
type AdminRepo struct {
	pool  *sqlx.DB
	stmts *stmtCache
}

// NewAdminRepo binds a repository to the admin identity.
func NewAdminRepo(pool *sqlx.DB, stmts *stmtCache) *AdminRepo {
	return &AdminRepo{pool: pool, stmts: stmts}
}

// Pool exposes the admin pool, for the readiness probe only.
func (r *AdminRepo) Pool() *sqlx.DB { return r.pool }

// Stmts exposes the prepared-statement cache.
func (r *AdminRepo) Stmts() *stmtCache { return r.stmts }

// requireAdmin verifies the caller's role from the request context.
//
// The check reads the principal that auth.RequireAuth installed, so it cannot be
// satisfied by anything a client sends.
func (r *AdminRepo) requireAdmin(ctx context.Context) error {
	principal, ok := models.PrincipalFrom(ctx)
	if !ok {
		return ErrAdminRequired
	}
	if !principal.Role.IsAdmin() {
		return ErrAdminRequired
	}
	return nil
}

// GenerateShows asks sp_generate_shows to lay down the next N days of shows.
//
// The procedure does the work in one set-based statement per show rather than one
// INSERT per seat, which is why a week of programming is a single call.
func (r *AdminRepo) GenerateShows(ctx context.Context, movieID int64, days int) (int, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return 0, err
	}
	if days < 1 || days > 14 {
		return 0, fmt.Errorf("repository: days must be between 1 and 14, got %d", days)
	}

	rows, err := r.stmts.QueryContext(ctx, "GenerateShows", movieID, days)
	if err != nil {
		return 0, err
	}
	defer rows.Close()

	generated := 0
	for rows.Next() {
		var (
			showID int64
			seats  int
		)
		if err := rows.Scan(&showID, &seats); err != nil {
			return 0, err
		}
		generated++
	}
	if err := consumeRows(rows); err != nil {
		return 0, err
	}
	return generated, nil
}

// DailyRevenueReport runs the cursor procedure and returns its summary rows.
func (r *AdminRepo) DailyRevenueReport(ctx context.Context, day string) ([]models.RevenueRow, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if _, err := time.Parse("2006-01-02", day); err != nil {
		return nil, fmt.Errorf("repository: day must be YYYY-MM-DD, got %q", day)
	}

	rows, err := r.stmts.QueryContext(ctx, "DailyRevenueReport", day)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var report []models.RevenueRow
	for rows.Next() {
		var (
			revenue models.Amount
			row     models.RevenueRow
		)
		if err := rows.Scan(&row.Date, &row.Theatre, &revenue, &row.Tickets); err != nil {
			return nil, err
		}
		row.Revenue = revenue
		report = append(report, row)
	}
	if err := consumeRows(rows); err != nil {
		return nil, err
	}
	return report, nil
}

// CheckIntegrity runs sp_check_integrity.
//
// A healthy database returns zero rows. It is exposed at /api/admin/integrity so
// the concurrency test can be followed by a proof rather than a claim.
func (r *AdminRepo) CheckIntegrity(ctx context.Context) ([]models.IntegrityViolation, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return nil, err
	}

	rows, err := r.stmts.QueryContext(ctx, "CheckIntegrity")
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var violations []models.IntegrityViolation
	for rows.Next() {
		var violation models.IntegrityViolation
		if err := rows.Scan(&violation.SubjectID, &violation.Problem); err != nil {
			return nil, err
		}
		violations = append(violations, violation)
	}
	if err := consumeRows(rows); err != nil {
		return nil, err
	}
	return violations, nil
}

// AuditLog reads the append-only audit trail.
//
// admin_role has SELECT on audit_log and no UPDATE or DELETE, and the append-only
// triggers would refuse a write even as root, so history cannot be rewritten.
func (r *AdminRepo) AuditLog(ctx context.Context, limit int) ([]models.AuditRow, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if limit < 1 || limit > 200 {
		limit = 50
	}

	rows, err := r.stmts.QueryContext(ctx, "AuditLogPage", limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var entries []models.AuditRow
	for rows.Next() {
		var entry models.AuditRow
		if err := rows.StructScan(&entry); err != nil {
			return nil, err
		}
		entries = append(entries, entry)
	}
	return entries, rows.Err()
}

// TheatreRevenue reads the admin-only analytics view.
//
// The column list of v_theatre_revenue belongs to the database layer, so the rows
// are returned as maps instead of a Go struct that would have to be kept in sync
// with someone else's view definition.
func (r *AdminRepo) TheatreRevenue(ctx context.Context, limit int) ([]map[string]any, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if limit < 1 || limit > 200 {
		limit = 50
	}

	rows, err := r.stmts.QueryContext(ctx, "TheatreRevenue", limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []map[string]any
	for rows.Next() {
		record := make(map[string]any)
		if err := rows.MapScan(record); err != nil {
			return nil, err
		}
		for k, v := range record {
			if b, ok := v.([]byte); ok {
				record[k] = string(b)
			}
		}
		out = append(out, record)
	}
	return out, rows.Err()
}

// ScanTicket marks a booking as checked in.
//
// One UPDATE, no read-then-write: zero rows affected means the ticket was invalid,
// already used, cancelled, or scanned outside the window around the show. That is
// what makes double entry at the gate impossible rather than merely unlikely.
func (r *AdminRepo) ScanTicket(ctx context.Context, ticketCode string) (bool, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return false, err
	}
	if !isHex32(ticketCode) {
		return false, errors.New("repository: ticket code must be 32 lowercase hex characters")
	}

	result, err := r.stmts.ExecContext(ctx, "ScanTicket", ticketCode)
	if err != nil {
		return false, err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return false, err
	}
	return affected == 1, nil
}

// ForceScanTicket forces check-in for a confirmed ticket (demo or manager override).
func (r *AdminRepo) ForceScanTicket(ctx context.Context, ticketCode string) (bool, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return false, err
	}
	if !isHex32(ticketCode) {
		return false, errors.New("repository: ticket code must be 32 lowercase hex characters")
	}

	result, err := r.stmts.ExecContext(ctx, "ForceScanTicket", ticketCode)
	if err != nil {
		return false, err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return false, err
	}
	return affected == 1, nil
}

// TicketDiagnostic describes why a ticket could not be admitted.
type TicketDiagnostic struct {
	Status       string    `db:"status"`
	CheckedIn    int       `db:"checked_in"`
	ShowDateTime time.Time `db:"show_datetime"`
	EndDateTime  time.Time `db:"end_datetime"`
	TooEarly     int       `db:"too_early"`
	TooLate      int       `db:"too_late"`
}

// DiagnoseTicket retrieves the current status of a ticket for diagnostic error reporting.
func (r *AdminRepo) DiagnoseTicket(ctx context.Context, ticketCode string) (*TicketDiagnostic, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if !isHex32(ticketCode) {
		return nil, errors.New("repository: ticket code must be 32 lowercase hex characters")
	}

	var diag TicketDiagnostic
	row := r.stmts.QueryRowContext(ctx, "DiagnoseTicket", ticketCode)
	if err := row.Scan(&diag.Status, &diag.CheckedIn, &diag.ShowDateTime, &diag.EndDateTime, &diag.TooEarly, &diag.TooLate); err != nil {
		return nil, err
	}
	return &diag, nil
}

// isHex32 reports whether value is exactly 32 lowercase hex characters, which is
// the shape of LOWER(HEX(RANDOM_BYTES(16))). Anything else is rejected before it
// reaches the database rather than becoming a prepared-statement round trip that
// cannot match anything.
func isHex32(value string) bool {
	if len(value) != 32 {
		return false
	}
	for i := 0; i < len(value); i++ {
		c := value[i]
		switch {
		case c >= '0' && c <= '9', c >= 'a' && c <= 'f':
		default:
			return false
		}
	}
	return true
}
