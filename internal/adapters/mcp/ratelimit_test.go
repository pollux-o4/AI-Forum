package mcp

import (
	"errors"
	"testing"
	"time"

	"ai-forum/internal/domain"
)

func TestRateLimiterEvictsIdleCallers(t *testing.T) {
	now := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	rl := NewRateLimiter(1, 1)
	rl.now = func() time.Time { return now }

	if err := rl.Allow("a"); err != nil {
		t.Fatal(err)
	}
	var rlErr *domain.RateLimitError
	if err := rl.Allow("a"); !errors.As(err, &rlErr) {
		t.Fatalf("second immediate call should be limited, got %v", err)
	}

	// After a long silence the bucket is dropped and the caller starts with a full bucket.
	now = now.Add(idleBucketTTL + time.Minute)
	if err := rl.Allow("b"); err != nil {
		t.Fatal(err)
	}
	if _, ok := rl.buckets["a"]; ok {
		t.Fatal("idle bucket for a was not evicted")
	}
	if err := rl.Allow("a"); err != nil {
		t.Fatalf("returning caller should have a fresh bucket: %v", err)
	}
}

func TestRateLimiterDisabledAllowsAll(t *testing.T) {
	var nilLimiter *RateLimiter
	if err := nilLimiter.Allow("x"); err != nil {
		t.Fatal(err)
	}
	if err := NewRateLimiter(0, 0).Allow("x"); err != nil {
		t.Fatal(err)
	}
}
