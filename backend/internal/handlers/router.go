package handlers

import (
	"context"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/gin-gonic/gin/binding"

	"github.com/grabmyseat/backend/internal/auth"
	"github.com/grabmyseat/backend/internal/middleware"
	"github.com/grabmyseat/backend/internal/models"
)

// NewRouter builds the HTTP surface.
//
// The route table is the readable statement of who may do what. Reading top to
// bottom: public reads, public auth, customer routes behind a verified token, and
// admin routes behind a verified token plus an ADMIN role -- with the pool chosen
// from that same role claim one layer down.
func (h *Handler) NewRouter() *gin.Engine {
	// Strict JSON binding for every handler: an unknown field is a 400, not a
	// silently ignored value. This is the setting that turns a client-supplied
	// "total" or "role" into a loud rejection.
	binding.EnableDecoderDisallowUnknownFields = true

	gin.SetMode(gin.ReleaseMode)
	engine := gin.New()

	engine.RedirectTrailingSlash = false
	// MaxMultipartMemory is irrelevant here -- there are no uploads -- but the
	// header limit is not.
	engine.MaxMultipartMemory = 1 << 20

	engine.Use(
		middleware.RequestID(),
		middleware.Recovery(h.log),
		middleware.Logger(h.log),
		middleware.SecureHeaders(),
		middleware.CORS(h.cfg.Security.CORSOrigins, true),
		middleware.BodyLimit(h.cfg.HTTP.MaxBodyBytes),
	)

	engine.HandleMethodNotAllowed = true
	// A POST to a GET-only route is a client mistake worth answering in the same
	// shape as every other error, so a frontend never has to parse Gin text.
	//
	// NoRoute and NoMethod are used rather than engine.Use: a global middleware
	// runs before the matched route handler as well, so registering the 404 writer
	// there would answer every request with 404 and then run the real handler
	// anyway. Gin still prepends the global handlers to these two, which is what
	// puts the correlation id in the body.
	engine.NoRoute(middleware.NotFound())
	engine.NoMethod(func(c *gin.Context) {
		c.JSON(http.StatusMethodNotAllowed, models.APIError{
			Error:     "That method is not allowed on this endpoint.",
			Code:      "METHOD_NOT_ALLOWED",
			RequestID: RequestID(c),
		})
	})

	h.registerHealth(engine)
	h.registerAuth(engine)
	h.registerPublic(engine)
	h.registerCustomer(engine)
	h.registerAdmin(engine)

	return engine
}

func (h *Handler) registerHealth(engine *gin.Engine) {
	// Liveness: is the process up. Deliberately does not touch the database, so a
	// database outage does not make the orchestrator restart a healthy process.
	engine.GET("/healthz", func(c *gin.Context) {
		ok(c, http.StatusOK, map[string]any{
			"status":         "ok",
			"env":            h.cfg.Env,
			"uptime_seconds": int(time.Since(h.started).Seconds()),
		})
	})

	// Readiness: can the process actually serve traffic. Both identities must
	// answer, because a service with only the admin pool would 403 every customer.
	engine.GET("/readyz", func(c *gin.Context) {
		ctx, cancel := timeoutContext(c, h.cfg.QueryTimeout)
		defer cancel()
		if err := h.pools.Ping(ctx); err != nil {
			h.fail(c, err)
			return
		}
		ok(c, http.StatusOK, map[string]any{
			"status": "ready",
			"pools":  h.pools.Stats(),
		})
	})
}

func (h *Handler) registerAuth(engine *gin.Engine) {
	group := engine.Group("/api/auth")
	if h.cfg.Security.RateLimitEnabled {
		// Keyed on IP and email together, so neither a botnet nor a deliberate
		// lock-out of one victim works on its own.
		group.POST("/login", loginLimiter(h.cfg.Security.LoginRateLimit, h.cfg.Security.LoginRateWindow), h.Login)
		group.POST("/register", loginLimiter(h.cfg.Security.LoginRateLimit, h.cfg.Security.LoginRateWindow), h.Register)
	} else {
		group.POST("/login", h.Login)
		group.POST("/register", h.Register)
	}
	group.POST("/refresh", h.Refresh)
	group.POST("/logout", h.Logout)
	group.GET("/me", auth.RequireAuth(h.auth), h.Me)
}

func (h *Handler) registerPublic(engine *gin.Engine) {
	group := engine.Group("/api")
	guard := middleware.RateLimit(
		h.cfg.Security.PublicRateLimit,
		h.cfg.Security.PublicRateWindow,
		"public",
		func(c *gin.Context) string { return c.ClientIP() },
	)
	if !h.cfg.Security.RateLimitEnabled {
		guard = func(c *gin.Context) { c.Next() }
	}

	group.GET("/cities", guard, h.Cities)
	group.GET("/movies", guard, h.Shows)
	group.GET("/shows", guard, h.Shows)
	group.GET("/shows/:id", guard, h.ShowDetail)
	group.GET("/shows/:id/seats", guard, h.SeatMap)
	group.GET("/food", guard, h.Food)

	// The seat stream is public and unauthenticated on purpose. It carries seat
	// statuses and nothing else -- no user id, no price, no hold token -- which is
	// what the blueprint requires so an anonymous seat map can still be live.
	stream := group.Group("/shows/:id/seats")
	stream.GET("/stream", h.StreamSeats)
	stream.GET("/stream/stats", guard, h.StreamStats)
}

func (h *Handler) registerCustomer(engine *gin.Engine) {
	group := engine.Group("/api", auth.RequireAuth(h.auth))

	group.POST("/shows/:id/lock", h.lockLimiter(), h.LockSeats)
	group.DELETE("/holds/:bookingID", h.ReleaseLock)

	group.GET("/bookings", h.Bookings)
	group.GET("/bookings/pending", h.PendingBooking)
	group.GET("/bookings/:bookingID", h.Booking)
	group.POST("/bookings/:bookingID/confirm", h.ConfirmBooking)
	group.POST("/bookings/:bookingID/cancel", h.CancelBooking)
	group.GET("/bookings/:bookingID/refund-preview", h.RefundPreview)
}

// lockLimiter caps how many holds one caller may take per window.
//
// Keyed per user id so one account cannot hoard every seat in the house, falling
// back to the address for an anonymous caller.
func (h *Handler) lockLimiter() gin.HandlerFunc {
	if !h.cfg.Security.RateLimitEnabled {
		return func(c *gin.Context) { c.Next() }
	}
	return middleware.RateLimit(
		h.cfg.Security.LockRateLimit,
		h.cfg.Security.LockRateWindow,
		"lock",
		middleware.UserKey,
	)
}

func (h *Handler) registerAdmin(engine *gin.Engine) {
	group := engine.Group("/api/admin",
		auth.RequireAuth(h.auth),
		auth.RequireRole(models.RoleAdmin),
	)

	group.POST("/shows/generate", h.GenerateShows)
	group.POST("/reports/revenue", h.DailyRevenue)
	group.GET("/integrity", h.Integrity)
	group.GET("/audit", h.AuditLog)
	group.GET("/revenue/theatres", h.TheatreRevenue)
	group.POST("/tickets/scan", h.ScanTicket)
}

func timeoutContext(c *gin.Context, d time.Duration) (context.Context, context.CancelFunc) {
	return context.WithTimeout(c.Request.Context(), d)
}
