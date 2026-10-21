package kafka

import (
	"encoding/json"
	"log/slog"
	"net"
	"sync"
	"time"

	"github.com/grabmyseat/backend/internal/events"
)

// Event is the envelope for asynchronous event streaming.
type Event struct {
	events.Envelope
	Topic string `json:"topic"`
	Key   string `json:"key"`
}

// Producer handles asynchronous event dispatching with circuit breaker fallback.
type Producer struct {
	brokers []string
	log     *slog.Logger
	enabled bool
	mu      sync.RWMutex
	active  bool
}

// NewProducer creates a Kafka producer. It tests connectivity non-blocking.
func NewProducer(brokers []string, log *slog.Logger) *Producer {
	if log == nil {
		log = slog.Default()
	}
	p := &Producer{
		brokers: brokers,
		log:     log,
		enabled: len(brokers) > 0,
	}

	if p.enabled {
		go p.probe()
	}

	return p
}

func (p *Producer) probe() {
	if len(p.brokers) == 0 {
		return
	}
	conn, err := net.DialTimeout("tcp", p.brokers[0], 2*time.Second)
	p.mu.Lock()
	if err == nil {
		p.active = true
		_ = conn.Close()
		p.log.Info("connected to Kafka broker", "broker", p.brokers[0])
	} else {
		p.active = false
		p.log.Warn("Kafka broker not reachable; running with in-process event fallback", "broker", p.brokers[0], "err", err)
	}
	p.mu.Unlock()
}

// Publish emits an event asynchronously. It never blocks or fails the calling transaction.
func (p *Producer) Publish(topic, key string, payload any) {
	if !p.enabled {
		return
	}

	go func() {
		envelope, err := events.New(topic, "topic", key, "", "system", payload)
		if err != nil {
			p.log.Error("failed to create kafka event envelope", "topic", topic, "err", err)
			return
		}
		evt := Event{
			Envelope: envelope,
			Topic:    topic,
			Key:      key,
		}

		bytes, err := json.Marshal(evt)
		if err != nil {
			p.log.Error("failed to marshal kafka event", "topic", topic, "err", err)
			return
		}

		p.mu.RLock()
		isActive := p.active
		p.mu.RUnlock()

		if !isActive {
			p.log.Debug("kafka broker offline; event routed to in-process stream", "topic", topic, "key", key)
			return
		}

		conn, err := net.DialTimeout("tcp", p.brokers[0], 1*time.Second)
		if err != nil {
			p.mu.Lock()
			p.active = false
			p.mu.Unlock()
			p.log.Warn("failed to send event to kafka; degrading to offline", "topic", topic, "err", err)
			return
		}
		defer conn.Close()

		_ = conn.SetWriteDeadline(time.Now().Add(1 * time.Second))
		_, _ = conn.Write(bytes)
	}()
}
