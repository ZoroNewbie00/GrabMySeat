// Package handlers holds the HTTP layer: routing, request decoding, response
// shapes and nothing else.
//
// The rules the handlers obey, which is what makes the security claims in the
// README checkable rather than aspirational:
//
//  1. A user id is read from one function, authenticated.UserID, and nowhere else.
//     No handler parses a user id out of a path, a body or a query string.
//  2. A request body is decoded with DisallowUnknownFields, so a client sending
//     {"total": 1} to the checkout endpoint gets a 400 instead of a silently
//     ignored field.
//  3. No handler builds SQL, opens a connection or chooses a pool. The only
//     database access is a call into the repository, and the repository was
//     constructed with the identity its role implies.
//  4. Errors leave through fail, so every response is the same JSON shape and no
//     MySQL text, SQL or stack trace can reach a client.
package handlers

import (
	"database/sql"
	"log/slog"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/grabmyseat/backend/internal/auth"
	"github.com/grabmyseat/backend/internal/config"
	"github.com/grabmyseat/backend/internal/database"
	"github.com/grabmyseat/backend/internal/dberr"
	"github.com/grabmyseat/backend/internal/models"
	"github.com/grabmyseat/backend/internal/repository"
	"github.com/grabmyseat/backend/internal/sse"
)

// Deps is everything the HTTP layer is allowed to depend on.
type Deps struct {
	Config *config.Config
	Pools  *database.Pools
	Auth   *auth.Manager
	Hub    *sse.Hub
	Log    *slog.Logger

	// The two prepared-statement caches. They are separate because a prepared
	// statement belongs to the identity that prepared it: a statement prepared as
	// gms_admin cannot be executed as gms_customer.
	CustomerStmts *repository.Statements
	AdminStmts    *repository.Statements
}

// Handler owns the routes and the two repositories.
type Handler struct {
	cfg      *config.Config
	pools    *database.Pools
	auth     *auth.Manager
	hub      *sse.Hub
	log      *slog.Logger
	customer *repository.CustomerRepo
	admin    *repository.AdminRepo
	started  time.Time
}

// New wires the repositories to the pools.
//
// The customer repository is bound to the customer identity and the admin
// repository to the admin identity, once, at start-up. There is no request-time
// path that rebinds either of them.
func New(deps Deps) (*Handler, error) {
	if deps.Config == nil || deps.Pools == nil || deps.Auth == nil || deps.Hub == nil {
		return nil, dberr.Internal(errMissingDeps)
	}
	if deps.CustomerStmts == nil || deps.AdminStmts == nil {
		return nil, dberr.Internal(errMissingDeps)
	}
	// Many error paths log directly rather than through fail. A nil logger here
	// would turn an error report into a nil dereference, which is the one situation
	// where the log matters most.
	if deps.Log == nil {
		deps.Log = slog.Default()
	}

	return &Handler{
		cfg:      deps.Config,
		pools:    deps.Pools,
		auth:     deps.Auth,
		hub:      deps.Hub,
		log:      deps.Log,
		customer: repository.NewCustomerRepo(deps.Pools.CustomerPool(), deps.CustomerStmts),
		admin:    repository.NewAdminRepo(deps.Pools.AdminPool(), deps.AdminStmts),
		started:  time.Now(),
	}, nil
}

// errMissingDeps is a wiring bug, not a request failure.
var errMissingDeps = errDeps("handlers: missing dependency")

type errDeps string

func (e errDeps) Error() string { return string(e) }

// errNoRowsSentinel is how the repository reports "no such row" and "not yours".
// dberr.From renders both as the same 404, so the handlers only need it to burn the
// bcrypt work on an unknown login.
var errNoRowsSentinel = sql.ErrNoRows

// UserID returns the authenticated caller's id.
//
// This is the only place in the service a handler can obtain a user id. Making it
// a function rather than a struct field means the "where did this id come from"
// question has exactly one answer at every call site.
func UserID(c *gin.Context) (int64, error) {
	principal, err := auth.MustPrincipal(c)
	if err != nil {
		return 0, err
	}
	if principal.UserID <= 0 {
		return 0, dberr.Unauthorized("Your session is invalid or has expired.")
	}
	return principal.UserID, nil
}

// fail writes err as the standard error body.
//
// dberr.From normalises first: an error that is already an *dberr.Error is
// rendered as-is, and anything else goes through the MySQL mapping, so a
// SIGNAL from a trigger and a validation failure in Go look the same to the
// frontend. The cause is logged with the correlation id and never rendered.
func (h *Handler) fail(c *gin.Context, err error) {
	apiErr := dberr.From(err)
	requestID := RequestID(c)

	if apiErr.Status >= http.StatusInternalServerError && h.log != nil {
		h.log.Error("request failed",
			"request_id", requestID,
			"method", c.Request.Method,
			"path", c.Request.URL.Path,
			"status", apiErr.Status,
			"code", apiErr.Code,
			"error", err,
		)
	}
	if apiErr.Status == http.StatusTooManyRequests {
		c.Header("Retry-After", "60")
	}
	c.AbortWithStatusJSON(apiErr.Status, apiErr.JSON(requestID))
}

// ok writes a success body.
func ok(c *gin.Context, status int, body any) {
	c.JSON(status, body)
}

// RequestID reads the correlation id installed by middleware.RequestID.
func RequestID(c *gin.Context) string {
	value, ok := c.Get(models.RequestIDKey)
	if !ok {
		return ""
	}
	id, _ := value.(string)
	return id
}
