package handlers

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	"github.com/grabmyseat/backend/internal/auth"
	"github.com/grabmyseat/backend/internal/models"
)

// Shows lists the shows playable for a city.
//
// Public and rate limited: this is the endpoint a city browse page hammers, and
// it returns only catalogue data. Identity is optional here -- a logged-in
// customer sees their own pending hold highlighted, an anonymous visitor sees the
// same shows without it.
func (h *Handler) Shows(c *gin.Context) {
	ctx := c.Request.Context()

	// The catalogue statements run as gms_customer, which has SELECT on the views
	// and nothing else.
	shows, err := h.customer.ShowsForCity(ctx, c.Query("city"))
	if err != nil {
		h.fail(c, err)
		return
	}

	viewerID := int64(0)
	if principal, ok := auth.PrincipalFrom(c); ok {
		viewerID = principal.UserID
	}
	if viewerID > 0 {
		if pending, err := h.customer.PendingBooking(ctx, viewerID); err == nil && pending.BookingID > 0 {
			// A resumed checkout. Reported so the UI can offer "continue payment"
			// instead of pretending the basket is empty.
			c.Header("X-Pending-Booking", strconv.FormatInt(pending.BookingID, 10))
		}
	}

	ok(c, http.StatusOK, map[string]any{"shows": shows})
}

// ShowDetail returns the header above the seat map.
func (h *Handler) ShowDetail(c *gin.Context) {
	showID, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}

	header, err := h.customer.ShowHeader(c.Request.Context(), showID)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, header)
}

// SeatMap returns the seat map for a show.
//
// This is the IDOR-relevant read in the whole service, so it is worth being
// explicit: the query selects from v_seat_status, which the customer role can
// read, and the repository collapses locked_by into a single boolean named Mine
// before the data leaves the package. No seat carries a holder's user id, so
// there is nothing for a prober to harvest by comparing maps for two users.
func (h *Handler) SeatMap(c *gin.Context) {
	showID, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}

	viewerID := int64(0)
	if principal, ok := auth.PrincipalFrom(c); ok {
		viewerID = principal.UserID
	}

	header, err := h.customer.ShowHeader(c.Request.Context(), showID)
	if err != nil {
		h.fail(c, err)
		return
	}
	seats, err := h.customer.ShowSeatMap(c.Request.Context(), showID, viewerID)
	if err != nil {
		h.fail(c, err)
		return
	}

	surgeApplied := false
	surgeMultiplier := 1.00
	total := header.Counts["available"] + header.Counts["locked"] + header.Counts["booked"]
	if total > 0 {
		occupancy := float64(header.Counts["locked"]+header.Counts["booked"]) / float64(total)
		if occupancy >= 0.90 {
			surgeApplied = true
			surgeMultiplier = 1.30
		} else if occupancy >= 0.70 {
			surgeApplied = true
			surgeMultiplier = 1.15
		}
	}

	ok(c, http.StatusOK, models.SeatMapResponse{
		ShowID:          header.ShowID,
		MovieID:         header.MovieID,
		MovieName:       header.MovieName,
		ScreenID:        header.ScreenID,
		ScreenName:      header.ScreenName,
		TheatreID:       header.TheatreID,
		TheatreName:     header.TheatreName,
		StartsAt:        header.StartsAt,
		Seats:           seats,
		Counts:          header.Counts,
		SurgeApplied:    surgeApplied,
		SurgeMultiplier: surgeMultiplier,
	})
}

// Cities lists the selectable cities.
func (h *Handler) Cities(c *gin.Context) {
	cities, err := h.customer.ListCities(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"cities": cities})
}

// Food lists the food combos, so the pre-order add-on can be priced server-side.
func (h *Handler) Food(c *gin.Context) {
	items, err := h.customer.FoodItems(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"items": items})
}
