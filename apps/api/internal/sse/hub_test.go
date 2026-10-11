package sse

import (
	"encoding/json"
	"errors"
	"sync"
	"testing"
	"time"
)

// The hub is the one piece of the streaming design that can be tested in full with
// no database, because it holds no database state. These tests cover the three
// properties the rest of the design leans on:
//
//   - Publish never blocks. A booking that has committed must not wait on a browser.
//   - A reconnecting client can be caught up, or told it cannot.
//   - No unbounded growth: per-show, total and history are all capped.

func TestPublishReachesEverySubscriberOfThatShow(t *testing.T) {
	hub := NewHub(5, 100, 16)
	defer hub.Close()

	first, err := hub.Subscribe(1)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	second, err := hub.Subscribe(1)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	elsewhere, err := hub.Subscribe(2)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}

	hub.Publish(1, EventSeatUpdate, map[string]any{"seat_id": 12, "status": "LOCKED"})

	for _, sub := range []*Subscriber{first, second} {
		select {
		case event := <-sub.Events():
			if event.Name != EventSeatUpdate {
				t.Errorf("name = %q", event.Name)
			}
			var payload struct {
				SeatID int64  `json:"seat_id"`
				Status string `json:"status"`
			}
			if err := json.Unmarshal(event.Data, &payload); err != nil {
				t.Fatalf("payload: %v", err)
			}
			if payload.SeatID != 12 || payload.Status != "LOCKED" {
				t.Errorf("payload = %+v", payload)
			}
		case <-time.After(time.Second):
			t.Fatal("the event never arrived")
		}
	}

	// The point of per-show rooms: a show's activity must not wake a browser
	// watching a different show.
	select {
	case event := <-elsewhere.Events():
		t.Fatalf("show 2 received an event for show 1: %+v", event)
	default:
	}
}

func TestEventIDsAreMonotonic(t *testing.T) {
	hub := NewHub(5, 100, 16)
	defer hub.Close()

	sub, err := hub.Subscribe(1)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}

	for i := 0; i < 5; i++ {
		hub.Publish(1, EventSeatUpdate, map[string]any{"n": i})
	}

	var last uint64
	for i := 0; i < 5; i++ {
		event := <-sub.Events()
		if event.ID <= last {
			t.Fatalf("event %d has id %d, not above %d", i, event.ID, last)
		}
		last = event.ID
	}
}

func TestSequenceIsGlobalNotPerShow(t *testing.T) {
	// A global sequence is what lets a client notice that events were dropped: a
	// per-show counter would restart at 1 on every show and hide the gap.
	hub := NewHub(5, 100, 16)
	defer hub.Close()

	hub.Publish(1, EventSeatUpdate, map[string]any{"n": 1})
	hub.Publish(2, EventSeatUpdate, map[string]any{"n": 2})

	first, _ := hub.ReplaySince(1, 0)
	second, _ := hub.ReplaySince(2, 0)
	if len(first) != 1 || len(second) != 1 {
		t.Fatalf("history: show 1 has %d, show 2 has %d", len(first), len(second))
	}
	if first[0].ID == second[0].ID {
		t.Fatal("two different shows produced the same event id")
	}
}

func TestPublishDoesNotBlockOnASlowSubscriber(t *testing.T) {
	// This is the property that keeps a booking transaction off the SSE path. The
	// subscriber never reads, its buffer fills, and Publish must still return.
	hub := NewHub(5, 100, 16)
	defer hub.Close()

	sub, err := hub.Subscribe(1)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}

	done := make(chan struct{})
	go func() {
		defer close(done)
		for i := 0; i < clientBuffer*4; i++ {
			hub.Publish(1, EventSeatUpdate, map[string]any{"n": i})
		}
	}()

	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("Publish blocked on a subscriber that was not reading")
	}

	// The buffer holds at most clientBuffer events, and the rest were dropped
	// rather than queued. The next event's id reveals the gap.
	queued := len(sub.Events())
	if queued > clientBuffer {
		t.Fatalf("buffer holds %d events, cap is %d", queued, clientBuffer)
	}
}

func TestReplaySinceReturnsOnlyNewerEvents(t *testing.T) {
	hub := NewHub(5, 100, 32)
	defer hub.Close()

	for i := 0; i < 10; i++ {
		hub.Publish(1, EventSeatUpdate, map[string]any{"n": i})
	}

	// Ten events were published, so the ids are 1..10 and a client that last saw 7
	// is missing 8, 9 and 10.
	after, complete := hub.ReplaySince(1, 7)
	if !complete {
		t.Fatal("a client 3 events behind was told the gap was too large")
	}
	if len(after) != 3 {
		t.Fatalf("replayed %d events, want 3 (ids 8, 9 and 10)", len(after))
	}
	if after[0].ID != 8 || after[1].ID != 9 || after[2].ID != 10 {
		t.Fatalf("replayed ids %d, %d and %d", after[0].ID, after[1].ID, after[2].ID)
	}
}

func TestReplaySinceReportsAnUnbridgeableGap(t *testing.T) {
	hub := NewHub(5, 100, 4)
	defer hub.Close()

	for i := 0; i < 20; i++ {
		hub.Publish(1, EventSeatUpdate, map[string]any{"n": i})
	}

	// History holds the last 4 events, so a client that last saw event 1 cannot be
	// caught up and must be told to refetch the whole map.
	events, complete := hub.ReplaySince(1, 1)
	if complete {
		t.Fatalf("an unbridgeable gap was reported as complete, replaying %d events", len(events))
	}
	if len(events) != 0 {
		t.Fatalf("a partial replay was returned with complete=false: %d events", len(events))
	}
}

func TestReplayOfAnUnknownShowIsComplete(t *testing.T) {
	hub := NewHub(5, 100, 16)
	defer hub.Close()

	events, complete := hub.ReplaySince(999, 42)
	if !complete || len(events) != 0 {
		t.Fatalf("unknown show: %d events, complete = %v", len(events), complete)
	}
}

func TestPerShowConnectionCap(t *testing.T) {
	hub := NewHub(2, 100, 16)
	defer hub.Close()

	for i := 0; i < 2; i++ {
		if _, err := hub.Subscribe(1); err != nil {
			t.Fatalf("subscribe %d: %v", i, err)
		}
	}
	_, err := hub.Subscribe(1)
	if !errors.Is(err, ErrHubFull) {
		t.Fatalf("the third connection was allowed: %v", err)
	}

	// The cap is per show: another show still has room.
	if _, err := hub.Subscribe(2); err != nil {
		t.Fatalf("an unrelated show was blocked by show 1's cap: %v", err)
	}
}

func TestTotalConnectionCap(t *testing.T) {
	hub := NewHub(5, 3, 16)
	defer hub.Close()

	for show := int64(1); show <= 3; show++ {
		if _, err := hub.Subscribe(show); err != nil {
			t.Fatalf("subscribe show %d: %v", show, err)
		}
	}
	if _, err := hub.Subscribe(4); !errors.Is(err, ErrHubFull) {
		t.Fatalf("the global cap was not enforced: %v", err)
	}
	if hub.Total() != 3 {
		t.Errorf("Total = %d, want 3", hub.Total())
	}
}

func TestUnsubscribeFreesCapacity(t *testing.T) {
	hub := NewHub(1, 10, 16)
	defer hub.Close()

	first, err := hub.Subscribe(1)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	if _, err := hub.Subscribe(1); !errors.Is(err, ErrHubFull) {
		t.Fatal("the cap was not enforced")
	}

	hub.Unsubscribe(first)
	if hub.Subscribers(1) != 0 {
		t.Errorf("Subscribers = %d, want 0", hub.Subscribers(1))
	}
	if hub.Total() != 0 {
		t.Errorf("Total = %d, want 0", hub.Total())
	}
	if _, err := hub.Subscribe(1); err != nil {
		t.Fatalf("capacity was not released: %v", err)
	}
}

func TestUnsubscribeIsIdempotent(t *testing.T) {
	// The stream handler detaches from a defer while a publish may be closing the
	// same channel, so a double call must not panic on a closed channel.
	hub := NewHub(5, 100, 16)
	defer hub.Close()

	sub, err := hub.Subscribe(1)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	hub.Unsubscribe(sub)
	hub.Unsubscribe(sub)
	hub.Unsubscribe(nil)
	sub.Close()
}

func TestCloseDropsEverySubscriber(t *testing.T) {
	hub := NewHub(5, 100, 16)

	var subs []*Subscriber
	for show := int64(1); show <= 3; show++ {
		sub, err := hub.Subscribe(show)
		if err != nil {
			t.Fatalf("subscribe: %v", err)
		}
		subs = append(subs, sub)
	}

	hub.Close()

	if hub.Total() != 0 {
		t.Errorf("Total = %d after Close, want 0", hub.Total())
	}
	for i, sub := range subs {
		// A closed Done yields immediately rather than blocking the shutdown.
		select {
		case <-sub.Done():
		case <-time.After(time.Second):
			t.Errorf("subscriber %d was not closed: the socket would hang", i)
		}
	}

	// And the hub still works afterwards, because Close is called during shutdown
	// while in-flight handlers may still publish.
	if _, err := hub.Subscribe(1); err != nil {
		t.Fatalf("Subscribe after Close: %v", err)
	}
}

func TestHistoryIsCapped(t *testing.T) {
	hub := NewHub(5, 100, 3)
	defer hub.Close()

	for i := 0; i < 100; i++ {
		hub.Publish(1, EventSeatUpdate, map[string]any{"n": i})
	}

	events, _ := hub.ReplaySince(1, 0)
	if len(events) != 3 {
		t.Fatalf("history holds %d events, cap is 3", len(events))
	}
	if events[len(events)-1].ID != 100 {
		t.Fatalf("the newest retained event is %d, want 100", events[len(events)-1].ID)
	}
}

func TestUnmarshalablePayloadIsDropped(t *testing.T) {
	hub := NewHub(5, 100, 16)
	defer hub.Close()

	sub, err := hub.Subscribe(1)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}

	hub.Publish(1, EventSeatUpdate, map[string]any{"bad": make(chan int)})

	select {
	case event := <-sub.Events():
		t.Fatalf("an unmarshalable payload was delivered: %+v", event)
	default:
	}
	// The failed publish must not have consumed an event id either, or a client
	// would see a phantom gap.
	hub.Publish(1, EventSeatUpdate, map[string]any{"ok": true})
	event := <-sub.Events()
	if event.ID != 1 {
		t.Fatalf("the first delivered event has id %d, want 1", event.ID)
	}
}

func TestConcurrentPublishAndSubscribe(t *testing.T) {
	// The booking transaction publishes from a request goroutine while the SSE
	// handler subscribes and unsubscribes from its own. Run it under -race.
	hub := NewHub(50, 200, 64)
	defer hub.Close()

	var wg sync.WaitGroup

	for writer := 0; writer < 8; writer++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := 0; i < 200; i++ {
				hub.Publish(1, EventSeatUpdate, map[string]any{"n": i})
				hub.Publish(2, EventSeatUpdate, map[string]any{"n": i})
			}
		}()
	}

	for reader := 0; reader < 8; reader++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := 0; i < 50; i++ {
				sub, err := hub.Subscribe(int64(1 + i%2))
				if err != nil {
					continue
				}
				select {
				case <-sub.Events():
				case <-time.After(10 * time.Millisecond):
				}
				hub.Unsubscribe(sub)
			}
		}()
	}

	wg.Wait()

	if hub.Total() != 0 {
		t.Fatalf("Total = %d after every subscriber detached, want 0", hub.Total())
	}
}

func TestShowIDAndClock(t *testing.T) {
	hub := NewHub(5, 100, 16)
	defer hub.Close()

	sub, err := hub.Subscribe(42)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	if sub.ShowID() != 42 {
		t.Errorf("ShowID = %d, want 42", sub.ShowID())
	}

	frozen := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	hub.SetClock(func() time.Time { return frozen })
	hub.Publish(42, EventSeatUpdate, map[string]any{})

	if event := <-sub.Events(); !event.Emitted.Equal(frozen) {
		t.Errorf("Emitted = %v, want %v", event.Emitted, frozen)
	}
}
