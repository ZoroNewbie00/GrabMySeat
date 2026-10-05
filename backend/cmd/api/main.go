// Command api is the GrabMySeat backend.
//
// Start-up order matters and is deliberate:
//
//  1. Configuration is loaded and validated. A missing key or an empty admin DSN
//     stops the process here, before a listener exists.
//  2. Both MySQL identities are opened and their session settings verified.
//  3. Every SQL statement in the catalog is PREPAREd on its pool, so a bad
//     statement or a missing stored procedure is a boot failure rather than a
//     customer's 500.
//  4. Only then is the HTTP listener opened.
//
// Nothing listens until the service can actually serve a request, which is what
// keeps a rolling deploy from sending traffic to a half-initialised process.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/grabmyseat/backend/internal/auth"
	"github.com/grabmyseat/backend/internal/config"
	"github.com/grabmyseat/backend/internal/database"
	"github.com/grabmyseat/backend/internal/handlers"
	"github.com/grabmyseat/backend/internal/repository"
	"github.com/grabmyseat/backend/internal/sse"
)

func main() {
	if err := run(); err != nil {
		// A start-up failure is written to stderr with os.Exit, not slog, because
		// the logger may not exist yet.
		fmt.Fprintf(os.Stderr, "fatal: %v\n", err)
		os.Exit(1)
	}
}

func run() error {
	log := newLogger()
	slog.SetDefault(log)

	cfg, err := config.Load()
	if err != nil {
		return fmt.Errorf("configuration: %w", err)
	}
	log.Info("configuration loaded", "config", cfg.Redacted())

	// A boot context with a deadline: every start-up step gets the same budget, so
	// a database that is not answering produces a clear failure instead of a hang.
	bootCtx, cancelBoot := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancelBoot()

	pools, err := database.Open(bootCtx, cfg.Database, log)
	if err != nil {
		return err
	}
	defer pools.Close()

	// Two caches, because a prepared statement belongs to the identity that
	// prepared it. A statement prepared as gms_admin cannot be executed as
	// gms_customer, and keeping them apart makes that structural.
	//
	// Each cache prepares only its own scope, which is also why the customer pool
	// boots at all: customer_role has no EXECUTE on the admin procedures, so a
	// PREPARE of one there would be refused.
	customerStmts, err := repository.NewStmtCache(bootCtx, pools.CustomerPool(), repository.ScopeCustomer)
	if err != nil {
		return fmt.Errorf("prepare customer statements: %w", err)
	}
	defer customerStmts.Close()

	adminStmts, err := repository.NewStmtCache(bootCtx, pools.AdminPool(), repository.ScopeAdmin)
	if err != nil {
		return fmt.Errorf("prepare admin statements: %w", err)
	}
	defer adminStmts.Close()
	log.Info("statements prepared",
		"customer", len(customerStmts.Names()),
		"admin", len(adminStmts.Names()),
	)

	authManager, err := auth.LoadManager(cfg.JWT)
	if err != nil {
		return fmt.Errorf("jwt: %w", err)
	}

	hub := sse.NewHub(cfg.Security.SSEMaxPerClient, cfg.Security.SSEMaxTotal, 64)
	defer hub.Close()

	handler, err := handlers.New(handlers.Deps{
		Config:        cfg,
		Pools:         pools,
		Auth:          authManager,
		Hub:           hub,
		Log:           log,
		CustomerStmts: customerStmts,
		AdminStmts:    adminStmts,
	})
	if err != nil {
		return fmt.Errorf("handlers: %w", err)
	}

	server := &http.Server{
		Addr:    cfg.HTTP.Addr,
		Handler: handler.NewRouter(),
		// Every one of these timeouts exists to stop a slow or hostile client from
		// holding a connection and a goroutine indefinitely. WriteTimeout is left
		// at zero because SSE connections are long-lived by design; the per-handler
		// query timeouts and the SSE heartbeat bound them instead.
		ReadHeaderTimeout: cfg.HTTP.ReadHeaderTimeout,
		ReadTimeout:       cfg.HTTP.ReadTimeout,
		IdleTimeout:       cfg.HTTP.IdleTimeout,
		MaxHeaderBytes:    cfg.HTTP.MaxHeaderBytes,
		ErrorLog:          slog.NewLogLogger(log.Handler(), slog.LevelWarn),
	}

	errCh := make(chan error, 1)
	go func() {
		log.Info("listening", "addr", cfg.HTTP.Addr, "env", cfg.Env)
		if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
	}()

	signals := make(chan os.Signal, 1)
	signal.Notify(signals, os.Interrupt, syscall.SIGTERM)

	select {
	case err := <-errCh:
		return fmt.Errorf("listen: %w", err)
	case sig := <-signals:
		log.Info("shutting down", "signal", sig.String())
	}

	// Graceful shutdown: in-flight requests finish, then the pools close. The SSE
	// hub is closed first so open streams see a clean end instead of a hung socket.
	shutdownCtx, cancel := context.WithTimeout(context.Background(), cfg.ShutdownGrace)
	defer cancel()

	if err := server.Shutdown(shutdownCtx); err != nil {
		log.Error("graceful shutdown failed", "error", err)
	}
	hub.Close()
	log.Info("stopped")
	return nil
}

func newLogger() *slog.Logger {
	level := slog.LevelInfo
	if os.Getenv("LOG_LEVEL") == "debug" {
		level = slog.LevelDebug
	}
	// JSON, because the value of a structured logger is a log pipeline, and
	// because a demo log line is easier to read when it is machine-parseable.
	return slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: level}))
}
