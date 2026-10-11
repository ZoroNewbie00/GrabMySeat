package handlers

import (
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/grabmyseat/backend/internal/dberr"
	"github.com/grabmyseat/backend/internal/sse"
)

// StreamSeats is GET /api/shows/:id/seats/stream.
//
// Server-sent events are the right tool here: the traffic is one-way, it is plain
// HTTP, and the browser's EventSource reconnects on its own with Last-Event-ID,
// which is exactly the reconnect behaviour the seat map needs.
//
// What the stream deliberately does not carry: a user id, a price, a hold token.
// A seat event is "show_seat 412 is now LOCKED" and nothing more. That is what
// lets this endpoint be public -- an anonymous visitor can watch the same live map
// without being able to learn who is holding what.
func (h *Handler) StreamSeats(c *gin.Context) {
	showID, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}

	subscriber, err := h.hub.Subscribe(showID)
	if err != nil {
		// The hub is full: too many concurrent streams. 503 with a retry hint is
		// the honest answer, and far better than accepting connections and then
		// silently dropping events.
		h.fail(c, (&dberr.Error{
			Status:  http.StatusServiceUnavailable,
			Code:    dberr.CodeRetry,
			Message: "Too many live seat streams open. Try again in a moment.",
		}))
		return
	}
	defer h.hub.Unsubscribe(subscriber)

	header := c.Writer.Header()
	header.Set("Content-Type", "text/event-stream")
	header.Set("Cache-Control", "no-cache, no-transform")
	header.Set("Connection", "keep-alive")
	// Nginx buffers text/event-stream unless this is set, which turns a live
	// stream into one big delivery at the end.
	header.Set("X-Accel-Buffering", "no")
	c.Status(http.StatusOK)
	c.Writer.Flush()

	// A hello frame with the stream's starting event id. Without it the client has
	// no id to send back as Last-Event-ID after its first reconnect.
	lastEventID := uint64(0)
	if raw := c.GetHeader("Last-Event-ID"); raw != "" {
		if parsed, err := strconv.ParseUint(raw, 10, 64); err == nil {
			lastEventID = parsed
		}
	}

	writeEvent := func(event sse.Event) bool {
		frame := fmt.Sprintf("id: %d\nevent: %s\ndata: %s\n\n", event.ID, event.Name, event.Data)
		if _, err := c.Writer.WriteString(frame); err != nil {
			return false
		}
		c.Writer.Flush()
		return true
	}

	// The greeting carries the current id rather than 0, so the client's next
	// Last-Event-ID reflects what it has actually received.
	greeting := sse.Event{
		ID:      lastEventID,
		Name:    sse.EventHello,
		Data:    []byte(`{"message":"connected"}`),
		Emitted: time.Now().UTC(),
	}
	// Replay before live: the events that happened while the socket was down come
	// first, then the subscriber starts receiving new ones. The hub snapshots the
	// subscriber before replay, so nothing can slip between the two.
	if missed, complete := h.hub.ReplaySince(showID, lastEventID); !complete {
		// The gap is older than the retained history. A partial catch-up would
		// leave the browser believing it knew the whole map, so it is told to
		// refetch instead.
		greeting.Data = []byte(`{"message":"resync","reason":"history_truncated"}`)
	} else {
		for _, event := range missed {
			if !writeEvent(event) {
				return
			}
			lastEventID = event.ID
		}
	}
	if !writeEvent(greeting) {
		return
	}

	heartbeat := time.NewTicker(h.cfg.Security.SSEHeartbeat)
	defer heartbeat.Stop()

	ctx := c.Request.Context()
	for {
		select {
		case <-ctx.Done():
			// The browser navigated away or the server is shutting down. Nothing to
			// do but let the deferred Unsubscribe release the slot.
			return

		case <-subscriber.Done():
			// Hub.Close during shutdown, or a hub-level detach.
			return

		case event := <-subscriber.Events():
			if event.ID <= lastEventID {
				continue
			}
			if !writeEvent(event) {
				return
			}
			lastEventID = event.ID

		case <-heartbeat.C:
			// A comment frame. It keeps intermediaries from reaping an idle
			// connection and lets the server notice a dead socket.
			if _, err := c.Writer.WriteString(": keep-alive\n\n"); err != nil {
				return
			}
			c.Writer.Flush()
		}
	}
}

// StreamStats reports how many streams are open. Used by the demo to show that
// the fan-out is real.
func (h *Handler) StreamStats(c *gin.Context) {
	showID, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{
		"show_id":       showID,
		"subscribers":   h.hub.Subscribers(showID),
		"total_streams": h.hub.Total(),
	})
}
