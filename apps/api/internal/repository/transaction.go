package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/go-sql-driver/mysql"
	"github.com/jmoiron/sqlx"
)

// mySQLError aliases the driver's error type so the rest of the package does not
// need to import it directly.
type mySQLError = mysql.MySQLError

// TxOptions is the isolation the write paths use.
//
// REPEATABLE READ is the InnoDB default and the level the project declares and
// demonstrates. It is set explicitly rather than inherited so that the choice is
// visible in the code and survives a driver default change.
var TxOptions = &sql.TxOptions{Isolation: sql.LevelRepeatableRead}

// retryable are the two concurrency outcomes a write path may safely repeat:
// a deadlock victim (1213) and a lock-wait timeout (1205). Both are handled once
// and only once; anything else is surfaced.
var retryable = map[uint16]struct{}{
	1213: {}, // ER_LOCK_DEADLOCK
	1205: {}, // ER_LOCK_WAIT_TIMEOUT
}

// IsRetryable reports whether err is a deadlock or lock-wait timeout.
//
// The check uses the driver's error number, not the message text, so a wording
// change in MySQL cannot silently disable the retry.
func IsRetryable(err error) bool {
	var myErr *mySQLError
	if errors.As(err, &myErr) {
		_, ok := retryable[myErr.Number]
		return ok
	}
	return errors.Is(err, context.DeadlineExceeded)
}

// WithRetry runs fn, retrying once on a deadlock or lock-wait timeout.
//
// One retry only. A transaction that dies twice in a row is a genuine contention
// problem and the customer should be told to try again, not held in a retry loop.
func WithRetry(ctx context.Context, fn func(ctx context.Context) error) error {
	err := fn(ctx)
	if err == nil || !IsRetryable(err) {
		return err
	}
	return fn(ctx)
}

// InTx runs fn inside a transaction, committing on success and rolling back on
// failure or panic.
//
// fn receives a statement cache bound to the transaction, so a statement executed
// inside is still the prepared statement from the catalog rather than a freshly
// built string. base supplies those prepared statements.
func InTx(ctx context.Context, pool *sqlx.DB, base *stmtCache, fn func(ctx context.Context, stmts *stmtCache) error) (err error) {
	tx, err := pool.BeginTxx(ctx, TxOptions)
	if err != nil {
		return fmt.Errorf("repository: begin transaction: %w", err)
	}

	committed := false
	defer func() {
		if recovered := recover(); recovered != nil {
			_ = tx.Rollback()
			panic(recovered)
		}
		if !committed {
			// A rollback failure must not mask the original error, so it is
			// only reported when there was no error to begin with.
			if rbErr := tx.Rollback(); rbErr != nil && err == nil {
				err = fmt.Errorf("repository: rollback: %w", rbErr)
			}
		}
	}()

	if err := fn(ctx, txStmts(tx, base)); err != nil {
		return err
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("repository: commit: %w", err)
	}
	committed = true
	return nil
}

// txStmts binds prepared statements to a transaction.
//
// sqlx's Tx.Stmtx re-points an existing prepared statement at the transaction's
// connection, which is what lets the same catalog serve both pooled and
// transactional execution. A nil base cache yields a view that refuses to run
// rather than silently falling back to the pool, because running a transactional
// statement on the pool would escape the transaction entirely.
func txStmts(tx *sqlx.Tx, base *stmtCache) *stmtCache {
	if base == nil {
		return &stmtCache{stmts: map[string]*sqlx.Stmt{}}
	}

	base.mu.RLock()
	stmts := make(map[string]*sqlx.Stmt, len(base.stmts))
	names := make([]string, 0, len(base.order))
	for name, stmt := range base.stmts {
		stmts[name] = tx.StmtxContext(context.Background(), stmt)
		names = append(names, name)
	}
	base.mu.RUnlock()

	return &stmtCache{stmts: stmts, sql: base.sql, order: names}
}

// QueryTimeout derives a per-query deadline from the request context.
//
// A hung statement must not hold a pooled connection for the life of the
// process; innodb_lock_wait_timeout=5 bounds the row-lock case and this bounds
// everything else.
func QueryTimeout(ctx context.Context, d time.Duration) (context.Context, context.CancelFunc) {
	if d <= 0 {
		return context.WithCancel(ctx)
	}
	return context.WithTimeout(ctx, d)
}
