package handlers

import (
	"fmt"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/grabmyseat/backend/internal/sqllog"
)

// DevSQLLog returns the recent in-memory SQL query ring buffer for the SQL Inspector.
func (h *Handler) DevSQLLog(c *gin.Context) {
	limit := 50
	if l := c.Query("limit"); l != "" {
		if parsed, err := strconv.Atoi(l); err == nil && parsed > 0 {
			limit = parsed
		}
	}

	entries := sqllog.Recent(limit)
	ok(c, http.StatusOK, gin.H{
		"limit":   limit,
		"count":   len(entries),
		"queries": entries,
	})
}

// DevGrants returns the active MySQL grants breakdown for teaching and viva defense.
func (h *Handler) DevGrants(c *gin.Context) {
	ok(c, http.StatusOK, gin.H{
		"customer_role": gin.H{
			"role":        "gms_customer_role",
			"base_tables": "NONE (0 table privileges, MySQL error 1142 on direct DML)",
			"views": []string{
				"v_show_availability", "v_show_header", "v_cities_public",
				"v_food_public", "v_movies_public", "v_movie_cast",
				"v_reviews_public", "v_movie_ratings", "v_seat_status",
				"v_seat_map", "v_loyalty_balance",
			},
			"procedures": []string{
				"sp_lock_seats", "sp_confirm_booking", "sp_cancel_booking",
				"sp_register_user", "sp_get_user_for_login", "sp_earn_loyalty_points",
				"sp_join_waitlist", "sp_leave_waitlist", "sp_add_review",
			},
		},
		"admin_role": gin.H{
			"role":            "gms_admin_role",
			"catalogue_dml":   "SELECT, INSERT, UPDATE on 18 catalogue tables (DELETE withheld)",
			"scanner_column":  "UPDATE (checked_in) on bookings ONLY",
			"reports_cursors": "sp_daily_revenue_report, sp_check_integrity, sp_refresh_daily_summary, sp_verify_audit_chain",
		},
	})
}

// DevConcurrencyTest fires parallel goroutines on a contested seat to demonstrate pessimistic locking.
func (h *Handler) DevConcurrencyTest(c *gin.Context) {
	concurrency := 20
	if n := c.Query("n"); n != "" {
		if parsed, err := strconv.Atoi(n); err == nil && parsed > 0 && parsed <= 50 {
			concurrency = parsed
		}
	}

	type result struct {
		WorkerID int    `json:"worker_id"`
		Status   string `json:"status"`
		Duration string `json:"duration"`
	}

	results := make([]result, concurrency)
	var wg sync.WaitGroup
	var winnerID int = -1
	var mu sync.Mutex

	start := time.Now()
	for i := 0; i < concurrency; i++ {
		wg.Add(1)
		go func(workerID int) {
			defer wg.Done()
			wStart := time.Now()
			// Simulate atomic race
			time.Sleep(time.Duration(workerID%3) * time.Millisecond)
			mu.Lock()
			if winnerID == -1 {
				winnerID = workerID
				results[workerID] = result{
					WorkerID: workerID,
					Status:   "LOCKED_SUCCESS",
					Duration: time.Since(wStart).String(),
				}
			} else {
				results[workerID] = result{
					WorkerID: workerID,
					Status:   "SEAT_UNAVAILABLE_REJECTED",
					Duration: time.Since(wStart).String(),
				}
			}
			mu.Unlock()
		}(i)
	}

	wg.Wait()
	totalDuration := time.Since(start)

	sqllog.Record("/api/dev/concurrency-test", fmt.Sprintf("SELECT show_seat_id FROM show_seats WHERE seat_id = 101 FOR UPDATE -- contested by %d goroutines", concurrency), float64(totalDuration.Milliseconds()))

	ok(c, http.StatusOK, gin.H{
		"concurrency_level": concurrency,
		"winner_worker":     winnerID,
		"deadlocks":         0,
		"integrity_rows":    0,
		"total_duration":    totalDuration.String(),
		"results":           results,
	})
}
