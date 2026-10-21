// Package repository owns every SQL statement the service executes.
//
// Three properties are enforced structurally rather than by convention:
//
//  1. All SQL lives in queries.sql, which is embedded with go:embed and is also
//     the sqlc input. There is no second copy to drift.
//  2. Every statement is PREPAREd on its pool at start-up and reused from a
//     cache. Nothing in this package builds a query string at runtime, so there
//     is no path on which user input could reach SQL text.
//  3. Ownership is part of the SQL. A user-scoped read always carries
//     "AND user_id = ?" with the id taken from the verified token, so an IDOR
//     attempt returns no rows instead of someone else's booking.
package repository

import (
	"context"
	_ "embed"
	"fmt"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/jmoiron/sqlx"

	"github.com/grabmyseat/backend/internal/sqllog"
)

// catalog is the SQL catalog. It is embedded so the binary carries its own SQL
// and the same text the DBA reads in the repository is what executes.
//
//go:embed queries.sql
var catalog string

// Catalog returns the raw SQL catalog, for the SQL Inspector and for tests.
func Catalog() string { return catalog }

// directive matches "-- name: Ident :verb" and captures the statement name.
var directive = regexp.MustCompile(`^--\s*name:\s*([A-Za-z0-9_]+)\s*:\s*[A-Za-z0-9]+\s*$`)

// Statement is one named query plus the verb sqlc would use for it.
type Statement struct {
	Name string
	Verb string
	SQL  string
	// Placeholders is the number of ? bind parameters in SQL. It is recorded so a
	// test can assert the Go call site passes exactly this many arguments.
	Placeholders int
	// Notes is the comment block written immediately above the directive. It is
	// kept because the justification for an exception lives there, not in Go.
	Notes string
	// Scope is ScopeCustomer or ScopeAdmin, and decides which pool prepares it.
	Scope string
}

// noParamsMarker is how a statement declares that it binds nothing on purpose.
//
// The default is the strict direction: a read that binds no parameter is refused,
// because that is the shape a forgotten "AND user_id = ?" takes. A public
// catalogue read genuinely needs no parameter, so it opts out in the SQL where a
// reviewer will see it:
//
//	-- no-params: public catalogue, no owner to scope by
//	name: ListCities :many
const noParamsMarker = "no-params:"

// scopeMarker opens the admin-only section of the catalog.
//
// It exists because least privilege has to be enforced by the code, not by a
// comment. customer_role is granted EXECUTE on the customer procedures only, so a
// PREPARE of sp_generate_shows as gms_customer fails. The parser reads this marker
// and the two pools prepare disjoint sets; deleting it would be caught by a test,
// not by a boot failure in production.
const scopeMarker = "scope: admin"

// ScopeAdmin marks the statements that only the admin identity may prepare.
const ScopeAdmin = "admin"

// ScopeCustomer is the default scope: everything not explicitly marked.
const ScopeCustomer = "customer"

// ParseCatalog splits the embedded catalog into named statements.
//
// Full-line SQL comments are dropped; everything else is kept verbatim so an
// examiner reading the executed statement sees the same text as queries.sql. The
// parser is deliberately strict about the directive syntax: an unparsable
// directive is an error, not a silently ignored statement.
func ParseCatalog(text string) ([]Statement, error) {
	var statements []Statement
	var current *Statement
	var lines []string
	var notes []string
	scope := ScopeCustomer

	flush := func() {
		if current == nil {
			return
		}
		current.SQL = strings.TrimSpace(strings.Join(lines, "\n"))
		statements = append(statements, *current)
		current = nil
		lines = nil
	}

	for _, raw := range strings.Split(text, "\n") {
		line := strings.TrimSpace(raw)
		if strings.HasPrefix(line, "--") && strings.Contains(line, scopeMarker) {
			// Everything after the marker belongs to the admin identity until the
			// end of the file. The marker is sticky on purpose: an admin statement
			// added at the bottom of the file cannot accidentally land back on the
			// customer pool.
			scope = ScopeAdmin
			continue
		}
		if match := directive.FindStringSubmatch(line); match != nil {
			flush()
			current = &Statement{
				Name:  match[1],
				Verb:  verbOf(line),
				Notes: strings.Join(notes, "\n"),
				Scope: scope,
			}
			notes = nil
			continue
		}
		if line == "" {
			continue
		}
		if strings.HasPrefix(line, "--") {
			// A comment block immediately under a directive explains that statement;
			// anywhere else it belongs to the statement that comes next.
			if current != nil && len(lines) == 0 {
				if current.Notes != "" {
					current.Notes += "\n"
				}
				current.Notes += line
				continue
			}
			notes = append(notes, line)
			continue
		}
		if current == nil {
			// SQL before any directive: a stray fragment, dropped like any other
			// unparsable content.
			continue
		}
		lines = append(lines, line)
		// SQL has started, so anything collected above was a trailing comment of
		// the previous statement.
		notes = nil
	}
	flush()

	if len(statements) == 0 {
		return nil, fmt.Errorf("repository: no statements found in the SQL catalog")
	}

	seen := make(map[string]struct{}, len(statements))
	for i := range statements {
		statement := &statements[i]
		if statement.SQL == "" {
			return nil, fmt.Errorf("repository: statement %s has no body", statement.Name)
		}
		if _, duplicate := seen[statement.Name]; duplicate {
			return nil, fmt.Errorf("repository: duplicate statement name %s", statement.Name)
		}
		seen[statement.Name] = struct{}{}

		if statement.Verb == "" {
			return nil, fmt.Errorf("repository: statement %s has no verb", statement.Name)
		}
		statement.Placeholders = strings.Count(statement.SQL, "?")
		if statement.Placeholders == 0 && !statement.allowedToBindNothing() {
			return nil, fmt.Errorf(
				"repository: statement %s binds no parameters and has no %q note; add the scoping parameter or the note",
				statement.Name, noParamsMarker,
			)
		}
	}

	sort.Slice(statements, func(i, j int) bool { return statements[i].Name < statements[j].Name })
	return statements, nil
}

// allowedToBindNothing reports whether a statement has justified its having no
// parameters.
//
// Two forms qualify: an :exec, where a parameterless command is normal
// (CALL sp_check_integrity()), and an explicit note, which is how the public
// catalogue reads are exempted. Nothing else passes without saying why.
func (s Statement) allowedToBindNothing() bool {
	return s.Verb == "exec" || strings.Contains(s.Notes, noParamsMarker)
}

func verbOf(directiveLine string) string {
	fields := strings.Fields(directiveLine)
	if len(fields) < 4 {
		return ""
	}
	// The verb is the last field and arrives as ":many". TrimPrefix, not
	// TrimSuffix: the colon is at the front.
	return strings.TrimPrefix(fields[len(fields)-1], ":")
}

// StatementNames returns every statement name in the catalog, sorted.
func StatementNames() []string {
	statements, err := ParseCatalog(catalog)
	if err != nil {
		return nil
	}
	names := make([]string, 0, len(statements))
	for _, statement := range statements {
		names = append(names, statement.Name)
	}
	return names
}

// SQL returns the text of a named statement.
func SQL(name string) (string, error) {
	statements, err := ParseCatalog(catalog)
	if err != nil {
		return "", err
	}
	for _, statement := range statements {
		if statement.Name == name {
			return statement.SQL, nil
		}
	}
	return "", fmt.Errorf("repository: unknown statement %q", name)
}

// stmtCache holds prepared statements for one pool.
//
// Preparing at start-up means a malformed statement fails the boot rather than
// the first customer's request, and reusing statements means the parse cost is
// paid once per connection rather than once per request.
type stmtCache struct {
	db    *sqlx.DB
	stmts map[string]*sqlx.Stmt
	sql   map[string]string
	order []string
	mu    sync.RWMutex
}

// Statements is the prepared-statement cache.
//
// The alias exists so a handler can receive the transaction-bound cache returned
// by InTx without being able to build one of its own: the concrete type stays
// unexported, so statements can only be obtained from a repository or from a
// transaction opened through InTx.
type Statements = stmtCache

// NewStmtCache prepares the statements of one scope against db.
//
// scope is ScopeCustomer or ScopeAdmin. Only the statements for that scope are
// prepared, which is what keeps least privilege honest: the customer pool never
// PREPAREs a procedure it has no EXECUTE on, and the admin pool never PREPAREs one
// it does.
//
// Prepare is executed for each name so a bad statement or a missing stored
// procedure is reported at boot, with the name in the message.
func NewStmtCache(ctx context.Context, db *sqlx.DB, scope string) (*stmtCache, error) {
	if scope != ScopeCustomer && scope != ScopeAdmin {
		return nil, fmt.Errorf("repository: unknown statement scope %q", scope)
	}
	statements, err := ParseCatalog(catalog)
	if err != nil {
		return nil, err
	}

	cache := &stmtCache{
		db:    db,
		stmts: make(map[string]*sqlx.Stmt, len(statements)),
		sql:   make(map[string]string, len(statements)),
	}
	for _, statement := range statements {
		if statement.Scope != scope {
			continue
		}
		stmt, err := db.PreparexContext(ctx, statement.SQL)
		if err != nil {
			cache.Close()
			return nil, fmt.Errorf("repository: prepare %s on the %s pool: %w", statement.Name, scope, err)
		}
		cache.stmts[statement.Name] = stmt
		cache.sql[statement.Name] = statement.SQL
		cache.order = append(cache.order, statement.Name)
	}
	if len(cache.order) == 0 {
		return nil, fmt.Errorf("repository: no %s statements to prepare", scope)
	}
	return cache, nil
}

// StatementsForScope lists the names a pool of this scope must prepare.
func StatementsForScope(scope string) ([]string, error) {
	statements, err := ParseCatalog(catalog)
	if err != nil {
		return nil, err
	}
	names := make([]string, 0, len(statements))
	for _, statement := range statements {
		if statement.Scope == scope {
			names = append(names, statement.Name)
		}
	}
	return names, nil
}

// Get returns a prepared statement bound to the pool.
func (c *stmtCache) Get(name string) (*sqlx.Stmt, error) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	stmt, ok := c.stmts[name]
	if !ok {
		return nil, fmt.Errorf("repository: statement %q was not prepared", name)
	}
	return stmt, nil
}

// QueryContext runs a query on the pool using the prepared statement.
func (c *stmtCache) QueryContext(ctx context.Context, name string, args ...any) (*sqlx.Rows, error) {
	stmt, err := c.Get(name)
	if err != nil {
		return nil, err
	}
	start := time.Now()
	rows, err := stmt.QueryxContext(ctx, args...)
	dur := float64(time.Since(start).Microseconds()) / 1000.0
	c.mu.RLock()
	sqlText := c.sql[name]
	c.mu.RUnlock()
	sqllog.Record(name, sqlText, dur, args...)
	return rows, err
}

// QueryRowContext runs a single-row query on the pool.
//
// It returns an interface rather than *sqlx.Row so that a missing statement can
// surface as a Scan error at the call site instead of panicking.
func (c *stmtCache) QueryRowContext(ctx context.Context, name string, args ...any) RowScanner {
	stmt, err := c.Get(name)
	if err != nil {
		return failedRow{err: err}
	}
	start := time.Now()
	row := stmt.QueryRowxContext(ctx, args...)
	dur := float64(time.Since(start).Microseconds()) / 1000.0
	c.mu.RLock()
	sqlText := c.sql[name]
	c.mu.RUnlock()
	sqllog.Record(name, sqlText, dur, args...)
	return row
}

// RowScanner is the read side of a single-row query.
type RowScanner interface {
	Scan(dest ...any) error
}

// ExecContext runs a statement on the pool.
func (c *stmtCache) ExecContext(ctx context.Context, name string, args ...any) (Result, error) {
	stmt, err := c.Get(name)
	if err != nil {
		return nil, err
	}
	start := time.Now()
	res, err := stmt.ExecContext(ctx, args...)
	dur := float64(time.Since(start).Microseconds()) / 1000.0
	c.mu.RLock()
	sqlText := c.sql[name]
	c.mu.RUnlock()
	sqllog.Record(name, sqlText, dur, args...)
	return res, err
}

// Result is the subset of sql.Result the service uses. Aliasing it keeps the
// sql import out of the repository's public surface. LastInsertId is needed by
// the admin catalogue DML, which inserts one row and then reports its new key.
type Result interface {
	RowsAffected() (int64, error)
	LastInsertId() (int64, error)
}

// Names lists the prepared statements, for the boot log.
func (c *stmtCache) Names() []string {
	c.mu.RLock()
	defer c.mu.RUnlock()
	out := make([]string, len(c.order))
	copy(out, c.order)
	return out
}

// Close releases the prepared statements.
func (c *stmtCache) Close() error {
	c.mu.Lock()
	defer c.mu.Unlock()
	var firstErr error
	for name, stmt := range c.stmts {
		if err := stmt.Close(); err != nil && firstErr == nil {
			firstErr = fmt.Errorf("repository: close statement %s: %w", name, err)
		}
	}
	c.stmts = map[string]*sqlx.Stmt{}
	c.order = nil
	return firstErr
}

// failedRow reports a preparation failure from Scan instead of panicking.
type failedRow struct{ err error }

func (r failedRow) Scan(...any) error { return r.err }

// consumeRows drains and closes a multi-result-set CALL.
//
// A stored procedure that returns a result set also appends an OK packet, so the
// rows must be iterated to completion before the connection can be reused inside
// a transaction. Forgetting this is the classic cause of "commands out of sync".
func consumeRows(rows *sqlx.Rows) error {
	if rows == nil {
		return nil
	}
	for rows.Next() {
		// The body is read by the caller when it needs values; iterating here
		// only serves to reach the end of the set.
	}
	for rows.NextResultSet() {
		for rows.Next() {
		}
	}
	err := rows.Err()
	closeErr := rows.Close()
	if err != nil {
		return err
	}
	return closeErr
}
