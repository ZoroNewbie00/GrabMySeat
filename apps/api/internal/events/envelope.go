// Package events defines the shared envelope used by asynchronous feature
// events. Payloads remain feature-specific, while the envelope gives Kafka,
// SSE, audit tooling, and the concurrency lab stable correlation metadata.
package events

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"time"
)

const CurrentSchemaVersion = 1

// Envelope is deliberately free of credentials and private recipient data.
// Consumers must be able to retry it safely using EventID and the aggregate
// identity without needing the original HTTP request.
type Envelope struct {
	EventID       string    `json:"event_id"`
	EventType     string    `json:"event_type"`
	SchemaVersion int       `json:"schema_version"`
	AggregateType string    `json:"aggregate_type"`
	AggregateID   string    `json:"aggregate_id"`
	CorrelationID string    `json:"correlation_id,omitempty"`
	ActorType     string    `json:"actor_type,omitempty"`
	OccurredAt    time.Time `json:"occurred_at"`
	Payload       any       `json:"payload"`
}

// New creates an envelope with a cryptographically random event identifier.
// The identifier is not a secret; randomness prevents collisions when a
// transaction emits multiple events with the same aggregate.
func New(eventType, aggregateType, aggregateID, correlationID, actorType string, payload any) (Envelope, error) {
	eventID, err := randomID()
	if err != nil {
		return Envelope{}, fmt.Errorf("events: generate event id: %w", err)
	}
	return Envelope{
		EventID:       eventID,
		EventType:     eventType,
		SchemaVersion: CurrentSchemaVersion,
		AggregateType: aggregateType,
		AggregateID:   aggregateID,
		CorrelationID: correlationID,
		ActorType:     actorType,
		OccurredAt:    time.Now().UTC(),
		Payload:       payload,
	}, nil
}

func randomID() (string, error) {
	var bytes [16]byte
	if _, err := rand.Read(bytes[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(bytes[:]), nil
}
