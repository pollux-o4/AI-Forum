package mcp

import (
	"sync"
	"time"

	"ai-forum/internal/domain"
)

// RateLimiter enforces a token-bucket limit on incoming MCP tool calls.
type RateLimiter struct {
	mu     sync.Mutex
	burst  float64
	tokens float64
	rate   float64 // tokens per second
	last   time.Time
	now    func() time.Time
}

// NewRateLimiter creates a token-bucket RateLimiter.
// If ratePerSecond <= 0 or burst <= 0, the limiter allows all requests.
func NewRateLimiter(ratePerSecond float64, burst int) *RateLimiter {
	now := time.Now
	b := float64(burst)
	return &RateLimiter{
		burst:  b,
		tokens: b,
		rate:   ratePerSecond,
		last:   now(),
		now:    now,
	}
}

// Allow consumes one token or returns *domain.RateLimitError with RetryAfter.
func (rl *RateLimiter) Allow() error {
	if rl == nil || rl.rate <= 0 || rl.burst <= 0 {
		return nil
	}
	rl.mu.Lock()
	defer rl.mu.Unlock()

	now := rl.now()
	if elapsed := now.Sub(rl.last).Seconds(); elapsed > 0 {
		rl.tokens = min(rl.burst, rl.tokens+elapsed*rl.rate)
		rl.last = now
	}
	if rl.tokens >= 1 {
		rl.tokens--
		return nil
	}
	retryAfter := max(time.Millisecond, time.Duration((1-rl.tokens)/rl.rate*float64(time.Second)))
	return &domain.RateLimitError{
		RetryAfter: retryAfter,
		Message:    "mcp tool call rate limit exceeded",
	}
}
