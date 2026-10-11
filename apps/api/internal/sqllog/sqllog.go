package sqllog

import (
	"strings"
	"sync"
	"time"
)

// Entry represents an executed SQL query captured in the dev ring buffer.
type Entry struct {
	Timestamp  time.Time `json:"timestamp"`
	Endpoint   string    `json:"endpoint"`
	Query      string    `json:"query"`
	Params     []any     `json:"params"`
	DurationMs float64   `json:"duration_ms"`
}

var (
	mu      sync.RWMutex
	entries = make([]Entry, 0, 200)
	maxLogs = 200
)

// Record logs a query execution to the in-memory ring buffer with sensitive parameter redaction.
func Record(endpoint string, query string, durationMs float64, params ...any) {
	mu.Lock()
	defer mu.Unlock()

	redacted := make([]any, len(params))
	lower := strings.ToLower(query)
	for i, p := range params {
		if s, ok := p.(string); ok {
			if strings.Contains(lower, "password") || strings.Contains(lower, "token") || strings.Contains(lower, "secret") {
				redacted[i] = "[REDACTED]"
				continue
			}
			if len(s) > 100 {
				redacted[i] = s[:97] + "..."
				continue
			}
		}
		redacted[i] = p
	}

	entry := Entry{
		Timestamp:  time.Now(),
		Endpoint:   endpoint,
		Query:      strings.TrimSpace(query),
		Params:     redacted,
		DurationMs: durationMs,
	}

	if len(entries) >= maxLogs {
		entries = entries[1:]
	}
	entries = append(entries, entry)
}

// Recent returns the last n queries from the ring buffer.
func Recent(limit int) []Entry {
	mu.RLock()
	defer mu.RUnlock()

	if limit <= 0 || limit > len(entries) {
		limit = len(entries)
	}

	result := make([]Entry, limit)
	start := len(entries) - limit
	for i := 0; i < limit; i++ {
		result[i] = entries[start+i]
	}
	return result
}
