package handlers

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/grabmyseat/backend/internal/dberr"
	"github.com/grabmyseat/backend/internal/sqllog"
)

type TheatreSummary struct {
	SummaryID        int64     `json:"summary_id" db:"summary_id"`
	TheatreID        int64     `json:"theatre_id" db:"theatre_id"`
	TheatreName      string    `json:"theatre_name" db:"theatre_name"`
	SummaryDate      string    `json:"summary_date" db:"summary_date"`
	TotalShows       int       `json:"total_shows" db:"total_shows"`
	TotalTicketsSold int       `json:"total_tickets_sold" db:"total_tickets_sold"`
	TotalRevenue     float64   `json:"total_revenue" db:"total_revenue"`
	AvgOccupancyPct  float64   `json:"avg_occupancy_pct" db:"avg_occupancy_pct"`
	LastRefreshedAt  time.Time `json:"last_refreshed_at" db:"last_refreshed_at"`
}

// AdminDailySummary returns the aggregated summary metrics from theatre_daily_summary.
func (h *Handler) AdminDailySummary(c *gin.Context) {
	ctx, cancel := timeoutContext(c, h.cfg.QueryTimeout)
	defer cancel()

	query := `
		SELECT s.summary_id, s.theatre_id, t.name AS theatre_name,
		       DATE_FORMAT(s.summary_date, '%Y-%m-%d') AS summary_date,
		       s.total_shows, s.total_tickets_sold, s.total_revenue,
		       s.avg_occupancy_pct, s.last_refreshed_at
		  FROM theatre_daily_summary s
		  JOIN theatres t ON t.theatre_id = s.theatre_id
		 ORDER BY s.summary_date DESC, s.total_revenue DESC
		 LIMIT 50`

	start := time.Now()
	rows, err := h.pools.AdminPool().QueryContext(ctx, query)
	dur := float64(time.Since(start).Milliseconds())
	sqllog.Record("/api/admin/analytics/daily-summary", query, dur)

	if err != nil {
		// If table empty, return empty list gracefully
		ok(c, http.StatusOK, gin.H{"summaries": []TheatreSummary{}})
		return
	}
	defer rows.Close()

	summaries := make([]TheatreSummary, 0)
	for rows.Next() {
		var s TheatreSummary
		if err := rows.Scan(
			&s.SummaryID, &s.TheatreID, &s.TheatreName,
			&s.SummaryDate, &s.TotalShows, &s.TotalTicketsSold,
			&s.TotalRevenue, &s.AvgOccupancyPct, &s.LastRefreshedAt,
		); err == nil {
			summaries = append(summaries, s)
		}
	}

	ok(c, http.StatusOK, gin.H{
		"count":     len(summaries),
		"summaries": summaries,
	})
}

// AdminRefreshDailySummary triggers stored procedure sp_refresh_daily_summary on demand.
func (h *Handler) AdminRefreshDailySummary(c *gin.Context) {
	ctx, cancel := timeoutContext(c, h.cfg.QueryTimeout)
	defer cancel()

	start := time.Now()
	_, err := h.pools.AdminPool().ExecContext(ctx, "CALL sp_refresh_daily_summary()")
	dur := float64(time.Since(start).Milliseconds())
	sqllog.Record("/api/admin/analytics/daily-summary/refresh", "CALL sp_refresh_daily_summary()", dur)

	if err != nil {
		h.fail(c, dberr.From(err))
		return
	}

	ok(c, http.StatusOK, gin.H{
		"status":  "refreshed",
		"message": "Theatre daily summary refreshed successfully via stored procedure.",
	})
}
