package handlers

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"github.com/grabmyseat/backend/internal/dberr"
)

// decode reads a JSON body strictly.
//
// Strictness is enabled once, globally, in NewRouter with
// binding.EnableDecoderDisallowUnknownFields. That is what turns a client that
// sends a field this API does not know -- a client-supplied total, a role, a
// user_id -- into a loud 400 rather than a request that looks honoured while the
// extra field is silently dropped. It is the cheapest possible defence against a
// price or identity field being trusted by accident later.
func decode(c *gin.Context, target any) error {
	if err := c.ShouldBindJSON(target); err != nil {
		return dberr.BadRequest("The request body is not valid JSON for this endpoint.")
	}
	return nil
}

// pathID reads a positive integer path parameter.
//
// Every id in this service is a positive integer primary key, so the validation
// is uniform and a non-numeric segment can never reach a prepared statement.
func pathID(c *gin.Context, name string) (int64, error) {
	value, err := strconv.ParseInt(c.Param(name), 10, 64)
	if err != nil || value <= 0 {
		return 0, dberr.BadRequest("The " + name + " in the URL is not a valid id.")
	}
	return value, nil
}

// queryInt reads an optional positive integer query parameter with a cap.
//
// Used for page sizes and limits so a client cannot ask for a million rows by
// editing one number in the address bar.
func queryInt(c *gin.Context, name string, fallback, max int) int {
	raw := strings.TrimSpace(c.Query(name))
	if raw == "" {
		return fallback
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value < 1 || value > max {
		return fallback
	}
	return value
}

// seatIDs validates a seat id list from the request body.
//
// The rules enforced here are the ones a client must not be able to talk its way
// past: at least one seat, no more than the configured maximum, no duplicates and
// no non-positive ids. The per-show total is capped again inside sp_lock_seats,
// because a check that exists only in Go is a check that can be bypassed by
// calling the procedure directly.
func (h *Handler) seatIDs(raw []int64) ([]int64, error) {
	if len(raw) == 0 {
		return nil, dberr.BadRequest("Select at least one seat.")
	}
	if len(raw) > h.cfg.MaxSeatsPerBooking {
		return nil, (&dberr.Error{
			Status:  http.StatusBadRequest,
			Code:    dberr.CodeSeatLimit,
			Message: "You can book at most " + strconv.Itoa(h.cfg.MaxSeatsPerBooking) + " seats in one booking.",
		})
	}

	seen := make(map[int64]struct{}, len(raw))
	out := make([]int64, 0, len(raw))
	for _, id := range raw {
		if id <= 0 {
			return nil, dberr.BadRequest("A seat id in the request is not valid.")
		}
		if _, duplicate := seen[id]; duplicate {
			return nil, dberr.BadRequest("The same seat was sent more than once.")
		}
		seen[id] = struct{}{}
		out = append(out, id)
	}
	return out, nil
}
