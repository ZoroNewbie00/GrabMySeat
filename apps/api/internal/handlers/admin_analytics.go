package handlers

import (
	"net/http"

	"github.com/gin-gonic/gin"
)

// listPayload wraps an analytics row slice under a stable key, so a report that
// returns no rows becomes {"rows":[]} rather than {"rows":null}.
func listPayload(rows any) map[string]any {
	return map[string]any{"rows": rows}
}

// TopMovies is GET /api/admin/analytics/top-movies.
func (h *Handler) TopMovies(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}
	rows, err := repo.TopMoviesByCity(c.Request.Context(), queryInt(c, "limit", 50, 200))
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, listPayload(rows))
}

// Occupancy is GET /api/admin/analytics/occupancy.
func (h *Handler) Occupancy(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}
	rows, err := repo.OccupancyByShow(c.Request.Context(), queryInt(c, "limit", 50, 200))
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, listPayload(rows))
}

// AboveAverageTheatres is GET /api/admin/analytics/occupancy/theatres.
func (h *Handler) AboveAverageTheatres(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}
	rows, err := repo.AboveAverageTheatres(c.Request.Context(), queryInt(c, "limit", 50, 200))
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, listPayload(rows))
}

// CouponUsage is GET /api/admin/analytics/coupons.
func (h *Handler) CouponUsage(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}
	rows, err := repo.CouponUsage(c.Request.Context(), queryInt(c, "limit", 50, 200))
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, listPayload(rows))
}

// FoodPopularity is GET /api/admin/analytics/food.
func (h *Handler) FoodPopularity(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}
	rows, err := repo.FoodPopularity(c.Request.Context(), queryInt(c, "limit", 50, 200))
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, listPayload(rows))
}

// RefundSummary is GET /api/admin/analytics/refunds.
func (h *Handler) RefundSummary(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}
	rows, err := repo.RefundSummary(c.Request.Context(), queryInt(c, "limit", 50, 200))
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, listPayload(rows))
}

// Activity is GET /api/admin/activity.
func (h *Handler) Activity(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}
	rows, err := repo.ActivityFeed(c.Request.Context(), queryInt(c, "limit", 100, 500))
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"entries": rows})
}

// MoviesWithoutShows is GET /api/admin/alerts/no-shows.
func (h *Handler) MoviesWithoutShows(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}
	rows, err := repo.MoviesWithoutShows(c.Request.Context(), queryInt(c, "limit", 50, 200))
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"movies": rows})
}

// InactiveCustomers is GET /api/admin/customers/inactive.
func (h *Handler) InactiveCustomers(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}
	rows, err := repo.InactiveCustomers(c.Request.Context(), queryInt(c, "limit", 50, 200))
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"customers": rows})
}
