// Package sse is the in-process fan-out hub behind GET /api/shows/:id/seats/stream.
//
// Design notes that matter for the demo:
//
//   - Publish never blocks. A slow browser must not be able to stall a booking
//     transaction, so a full subscriber buffer drops the event instead of
//     waiting. Because every event carries a monotonic id, the browser can see
//     the gap and refetch the seat map, which is a full resync rather than an
//     incremental patch that would be wrong.
//   - The hub keeps a short per-show history so a client that reconnects with
//     Last-Event-ID can be caught up without a database round trip.
//   - Events carry seat status only. No user id ever passes through here, which
//     is why the stream can be public.
package sse

import (
	"encoding/json"
	"errors"
	"fmt"
	"sync"
	"time"
)

// Event names. "seat_update" is what the React client listens for.
const (
	EventSeatUpdate = "seat_update"
	EventSnapshot   = "seat_snapshot"
	EventHello      = "hello"
)

// ErrHubFull is returned when a connection would exceed a configured cap.
var ErrHubFull = errors.New("sse: connection limit reached")

// clientBuffer is how many events a single subscriber may fall behind by.
const clientBuffer = 32

// Event is one message on a show's stream.
type Event struct {
	ID      uint64
	Name    string
	Data    []byte
	Emitted time.Time
}

// Subscriber is one browser connection.
//
// The channel is never closed. A closing channel cannot be sent to safely, and
// Publish has to run concurrently with the browser disconnecting: whichever order
// the two happen in, one of them would panic on a closed channel. Instead Done is
// closed to signal detachment, and the consumer selects on both.
type Subscriber struct {
	showID int64
	id     uint64
	events chan Event
	done   chan struct{}
	once   sync.Once
}

// Events is the receive side of the subscription.
func (s *Subscriber) Events() <-chan Event { return s.events }

// Done is closed when the subscriber is detached, whether by Unsubscribe, by
// Close, or by the hub being shut down.
func (s *Subscriber) Done() <-chan struct{} { return s.done }

// ShowID is the show this subscriber is watching.
func (s *Subscriber) ShowID() int64 { return s.showID }

// Close detaches the subscriber. Safe to call more than once, which matters
// because the stream handler calls it from a defer while a Publish may be in
// flight for this same subscriber.
func (s *Subscriber) Close() {
	s.once.Do(func() { close(s.done) })
}

// Hub fans events out to the browsers watching each show.
type Hub struct {
	mu          sync.RWMutex
	subscribers map[int64]map[uint64]*Subscriber
	history     map[int64][]Event
	sequence    uint64
	subSequence uint64
	total       int
	maxTotal    int
	maxPerShow  int
	historySize int
	now         func() time.Time
}

// NewHub builds a hub.
//
// maxPerShow and maxTotal bound memory: without them one crawler script could
// open thousands of long-lived connections and exhaust the process.
func NewHub(maxPerShow, maxTotal, historySize int) *Hub {
	if maxPerShow <= 0 {
		maxPerShow = 5
	}
	if maxTotal <= 0 {
		maxTotal = 1000
	}
	if historySize <= 0 {
		historySize = 64
	}
	return &Hub{
		subscribers: make(map[int64]map[uint64]*Subscriber),
		history:     make(map[int64][]Event),
		maxPerShow:  maxPerShow,
		maxTotal:    maxTotal,
		historySize: historySize,
		now:         time.Now,
	}
}

// SetClock replaces the hub clock. Test-only.
func (h *Hub) SetClock(now func() time.Time) { h.now = now }

// Subscribe attaches a new subscriber to a show's stream.
func (h *Hub) Subscribe(showID int64) (*Subscriber, error) {
	h.mu.Lock()
	defer h.mu.Unlock()

	room, ok := h.subscribers[showID]
	if !ok {
		room = make(map[uint64]*Subscriber)
		h.subscribers[showID] = room
	}
	if len(room) >= h.maxPerShow {
		return nil, fmt.Errorf("%w: %d connections already watching show %d", ErrHubFull, len(room), showID)
	}
	if h.total >= h.maxTotal {
		return nil, fmt.Errorf("%w: %d connections open in total", ErrHubFull, h.total)
	}

	h.subSequence++
	sub := &Subscriber{
		showID: showID,
		id:     h.subSequence,
		events: make(chan Event, clientBuffer),
		done:   make(chan struct{}),
	}
	room[sub.id] = sub
	h.total++
	return sub, nil
}

// Unsubscribe detaches a subscriber. Idempotent.
func (h *Hub) Unsubscribe(sub *Subscriber) {
	if sub == nil {
		return
	}
	h.mu.Lock()
	room, ok := h.subscribers[sub.showID]
	if ok {
		if _, present := room[sub.id]; present {
			delete(room, sub.id)
			h.total--
			if len(room) == 0 {
				delete(h.subscribers, sub.showID)
			}
		}
	}
	h.mu.Unlock()

	sub.Close()
}

// Publish marshals payload once and delivers it to every subscriber of showID.
//
// A full subscriber buffer drops this event rather than blocking: the booking
// that triggered it has already committed and must not wait for a browser.
func (h *Hub) Publish(showID int64, name string, payload any) {
	data, err := json.Marshal(payload)
	if err != nil {
		return
	}

	h.mu.Lock()
	defer h.mu.Unlock()

	h.sequence++
	event := Event{ID: h.sequence, Name: name, Data: data, Emitted: h.now()}
	h.recordLocked(showID, event)

	// The fan-out happens under the lock. That is safe because every send is
	// non-blocking, and it is what makes Unsubscribe atomic with respect to a
	// delivery: there is no window in which a subscriber is detached while an
	// event is still on its way to a channel nobody will drain.
	for _, sub := range h.subscribers[showID] {
		select {
		case <-sub.done:
			// Detached between snapshot and send.
			continue
		default:
		}
		select {
		case sub.events <- event:
		default:
			// Subscriber is too far behind. Dropping is safe: the client sees
			// the id gap on the next event and refetches the whole map.
		}
	}
}

// recordLocked appends to the per-show history. Caller holds h.mu.
func (h *Hub) recordLocked(showID int64, event Event) {
	entries := append(h.history[showID], event)
	if len(entries) > h.historySize {
		entries = entries[len(entries)-h.historySize:]
	}
	h.history[showID] = entries
}

// ReplaySince returns the buffered events for showID with an id greater than
// afterID, oldest first.
//
// This is what makes EventSource's automatic reconnect lossless for the last
// few seconds of activity: the browser sends Last-Event-ID and receives the
// events it missed. If the gap is larger than the retained history the caller
// should resend the whole seat map, which ReplaySince reports by returning
// false for complete.
func (h *Hub) ReplaySince(showID int64, afterID uint64) (events []Event, complete bool) {
	h.mu.RLock()
	defer h.mu.RUnlock()

	entries := h.history[showID]
	if len(entries) == 0 {
		return nil, true
	}
	if len(entries) == h.historySize && afterID > 0 && entries[0].ID > afterID+1 {
		// The oldest retained event is newer than the one the client last saw,
		// so at least one event has already been dropped from the buffer.
		return nil, false
	}
	for _, event := range entries {
		if event.ID > afterID {
			events = append(events, event)
		}
	}
	return events, true
}

// Subscribers reports how many browsers are watching a show.
func (h *Hub) Subscribers(showID int64) int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.subscribers[showID])
}

// Total reports how many streams are open across all shows.
func (h *Hub) Total() int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return h.total
}

// Close disconnects every subscriber. Called during graceful shutdown so the
// browser's EventSource sees a clean close instead of a hung socket.
func (h *Hub) Close() {
	h.mu.Lock()
	rooms := h.subscribers
	h.subscribers = make(map[int64]map[uint64]*Subscriber)
	h.total = 0
	h.mu.Unlock()

	for _, room := range rooms {
		for _, sub := range room {
			sub.Close()
		}
	}
}
