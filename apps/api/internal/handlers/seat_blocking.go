package handlers

import (
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/grabmyseat/backend/internal/dberr"
	"github.com/grabmyseat/backend/internal/sqllog"
)

type BlockSeatRequest struct {
	Reason string `json:"reason"`
}

// AdminBlockSeat allows staff to disable physically broken or maintenance seats for a show (Idea 7).
func (h *Handler) AdminBlockSeat(c *gin.Context) {
	showID, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || showID <= 0 {
		h.fail(c, dberr.BadRequest("Invalid show id."))
		return
	}
	seatID, err := strconv.ParseInt(c.Param("seatID"), 10, 64)
	if err != nil || seatID <= 0 {
		h.fail(c, dberr.BadRequest("Invalid seat id."))
		return
	}

	var req BlockSeatRequest
	_ = c.ShouldBindJSON(&req)
	if req.Reason == "" {
		req.Reason = "Maintenance / Damaged"
	}

	ctx, cancel := timeoutContext(c, h.cfg.QueryTimeout)
	defer cancel()

	start := time.Now()
	_, err = h.pools.AdminPool().ExecContext(ctx, "CALL sp_block_seat(?, ?, ?)", showID, seatID, req.Reason)
	dur := float64(time.Since(start).Milliseconds())
	sqllog.Record("/api/admin/shows/:id/seats/:seatID/block", "CALL sp_block_seat(?, ?, ?)", dur, showID, seatID, req.Reason)

	if err != nil {
		h.fail(c, dberr.From(err))
		return
	}

	ok(c, http.StatusOK, gin.H{
		"show_id": showID,
		"seat_id": seatID,
		"status":  "BLOCKED",
		"reason":  req.Reason,
	})
}

// AdminUnblockSeat restores a blocked seat to AVAILABLE status.
func (h *Handler) AdminUnblockSeat(c *gin.Context) {
	showID, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || showID <= 0 {
		h.fail(c, dberr.BadRequest("Invalid show id."))
		return
	}
	seatID, err := strconv.ParseInt(c.Param("seatID"), 10, 64)
	if err != nil || seatID <= 0 {
		h.fail(c, dberr.BadRequest("Invalid seat id."))
		return
	}

	ctx, cancel := timeoutContext(c, h.cfg.QueryTimeout)
	defer cancel()

	start := time.Now()
	_, err = h.pools.AdminPool().ExecContext(ctx, "CALL sp_unblock_seat(?, ?)", showID, seatID)
	dur := float64(time.Since(start).Milliseconds())
	sqllog.Record("/api/admin/shows/:id/seats/:seatID/block", "CALL sp_unblock_seat(?, ?)", dur, showID, seatID)

	if err != nil {
		h.fail(c, dberr.From(err))
		return
	}

	ok(c, http.StatusOK, gin.H{
		"show_id": showID,
		"seat_id": seatID,
		"status":  "AVAILABLE",
	})
}
