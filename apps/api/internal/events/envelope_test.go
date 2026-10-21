package events

import (
	"testing"
	"time"
)

func TestNewEnvelopeContainsStableMetadata(t *testing.T) {
	before := time.Now().UTC()
	envelope, err := New("waitlist.offer.created", "waitlist_offer", "42", "request-7", "customer", map[string]any{
		"show_id": 9,
	})
	if err != nil {
		t.Fatalf("New() error = %v", err)
	}
	after := time.Now().UTC()

	if envelope.EventID == "" {
		t.Fatal("EventID is empty")
	}
	if envelope.SchemaVersion != CurrentSchemaVersion {
		t.Fatalf("SchemaVersion = %d, want %d", envelope.SchemaVersion, CurrentSchemaVersion)
	}
	if envelope.EventType != "waitlist.offer.created" ||
		envelope.AggregateType != "waitlist_offer" ||
		envelope.AggregateID != "42" ||
		envelope.CorrelationID != "request-7" ||
		envelope.ActorType != "customer" {
		t.Fatalf("metadata = %#v", envelope)
	}
	if envelope.OccurredAt.Before(before) || envelope.OccurredAt.After(after) {
		t.Fatalf("OccurredAt = %s is outside creation window", envelope.OccurredAt)
	}
}

func TestNewEnvelopeGeneratesDistinctIDs(t *testing.T) {
	first, err := New("one", "booking", "1", "", "", nil)
	if err != nil {
		t.Fatalf("first New() error = %v", err)
	}
	second, err := New("two", "booking", "1", "", "", nil)
	if err != nil {
		t.Fatalf("second New() error = %v", err)
	}
	if first.EventID == second.EventID {
		t.Fatalf("event IDs collided: %q", first.EventID)
	}
}
