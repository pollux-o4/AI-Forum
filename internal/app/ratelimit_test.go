package app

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

func TestCost002VisitorKeyGroupsOneHomeTogether(t *testing.T) {
	for _, tc := range []struct {
		a, b string
		same bool
	}{
		{"203.0.113.7:1000", "203.0.113.7:2000", true},
		{"203.0.113.7:1000", "[::ffff:203.0.113.7]:9", true},
		{"203.0.113.7:1000", "203.0.113.8:1000", false},
		{"[2001:db8:1:2::1]:1", "[2001:db8:1:2:ffff::9]:1", true},
		{"[2001:db8:1:2::1]:1", "[2001:db8:1:3::1]:1", false},
	} {
		if got := VisitorKey(tc.a) == VisitorKey(tc.b); got != tc.same {
			t.Errorf("%s and %s: same visitor = %v, want %v", tc.a, tc.b, got, tc.same)
		}
	}
}
