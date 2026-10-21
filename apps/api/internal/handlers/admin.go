package handlers

import (
	"fmt"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/grabmyseat/backend/internal/dberr"
)

type generateRequest struct {
	MovieID int64 `json:"movie_id" binding:"required"`
	Days    int   `json:"days"     binding:"required,min=1,max=14"`
}

type revenueRequest struct {
	Day string `json:"day" binding:"required"`
}

// GenerateShows is POST /api/admin/shows/generate.
//
// The admin identity runs sp_generate_shows, which writes every show and every
// show_seats row for the requested window. It is one call rather than one request
// per show because the set-based insert is the difference between a demo that
// loads and one that does not.
func (h *Handler) GenerateShows(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	var body generateRequest
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	generated, err := repo.GenerateShows(c.Request.Context(), body.MovieID, body.Days)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusCreated, map[string]any{"shows_generated": generated})
}

// DailyRevenue runs the cursor procedure for one day.
func (h *Handler) DailyRevenue(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	var body revenueRequest
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	report, err := repo.DailyRevenueReport(c.Request.Context(), body.Day)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"day": body.Day, "rows": report})
}

// Integrity is GET /api/admin/integrity.
//
// This is the endpoint that turns "the concurrency test passed" into evidence:
// sp_check_integrity returns the rows it can prove are wrong, and a healthy
// database returns none.
func (h *Handler) Integrity(c *gin.Context) {
	timeout := h.cfg.QueryTimeout
	if timeout < 15*time.Second {
		timeout = 15 * time.Second
	}
	ctx, cancel := timeoutContext(c, timeout)
	defer cancel()

	repo, err := h.adminRepo(ctx)
	if err != nil {
		h.fail(c, err)
		return
	}

	violations, err := repo.CheckIntegrity(ctx)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{
		"violations": violations,
		"healthy":    len(violations) == 0,
	})
}

// AuditLog is GET /api/admin/audit.
//
// audit_log is append-only: admin_role has SELECT and no UPDATE or DELETE, and the
// triggers would refuse a write even as root. A history that cannot be rewritten is
// worth demonstrating rather than claiming.
func (h *Handler) AuditLog(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	limit := queryInt(c, "limit", 50, 200)
	entries, err := repo.AuditLog(c.Request.Context(), limit)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"entries": entries})
}

// TheatreRevenue is GET /api/admin/revenue/theatres.
func (h *Handler) TheatreRevenue(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	rows, err := repo.TheatreRevenue(c.Request.Context(), queryInt(c, "limit", 50, 200))
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"rows": rows})
}

// ScanTicket is POST /api/admin/tickets/scan.
//
// One UPDATE with a guard in the WHERE clause. RowsAffected of 1 means the scan was
// accepted; 0 means the code is unknown, already used, cancelled or outside the
// window around the show. Double entry at the gate is impossible rather than
// merely unlikely, because the update is the check.
func (h *Handler) ScanTicket(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	var body struct {
		TicketCode string `json:"ticket_code" binding:"required,len=32,hexadecimal"`
		Force      bool   `json:"force"`
	}
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	var accepted bool
	if body.Force {
		accepted, err = repo.ForceScanTicket(c.Request.Context(), body.TicketCode)
	} else {
		accepted, err = repo.ScanTicket(c.Request.Context(), body.TicketCode)
	}
	if err != nil {
		h.fail(c, err)
		return
	}

	if !accepted {
		diag, diagErr := repo.DiagnoseTicket(c.Request.Context(), body.TicketCode)
		if diagErr != nil || diag == nil {
			h.fail(c, dberr.Conflict(dberr.CodeInvalidValue, "This ticket code was not found."))
			return
		}
		if diag.CheckedIn == 1 {
			h.fail(c, dberr.Conflict(dberr.CodeDuplicate, "This ticket has already been used and checked in."))
			return
		}
		if diag.Status != "CONFIRMED" {
			h.fail(c, dberr.Conflict(dberr.CodeInvalidValue, fmt.Sprintf("Booking is %s (not confirmed).", diag.Status)))
			return
		}
		if diag.TooEarly == 1 {
			h.fail(c, dberr.Conflict(dberr.CodeInvalidValue, fmt.Sprintf("Gate check-in not open yet. Doors open 2 hours before showtime (at %s). Use Force Check-In for demo testing.", diag.ShowDateTime.Format("03:04 PM, 02 Jan"))))
			return
		}
		if diag.TooLate == 1 {
			h.fail(c, dberr.Conflict(dberr.CodeInvalidValue, "This screening has already ended."))
			return
		}
		h.fail(c, dberr.Conflict(dberr.CodeInvalidValue, "This ticket cannot be checked in."))
		return
	}

	ok(c, http.StatusOK, map[string]any{
		"ticket_code":   body.TicketCode,
		"checked_in_at": time.Now().UTC(),
		"forced":        body.Force,
		"message":       "Ticket verified and admitted successfully.",
	})
}
