package app

import (
	"net"
	"net/netip"
	"sync"
	"time"

	"ai-forum/internal/domain"
)

const (
	// idleBucketTTL is how long a caller may stay silent before its bucket is dropped.
	idleBucketTTL = 10 * time.Minute
	// sweepEvery bounds how often the idle buckets are scanned.
	sweepEvery = time.Minute
)

type bucket struct {
	tokens float64
	last   time.Time
}

// RateLimiter is a token bucket per caller key. Idle buckets are evicted, so one noisy caller
// cannot throttle the others and the map cannot grow without bound.
type RateLimiter struct {
	mu        sync.Mutex
	rate      float64 // tokens per second
	burst     float64
	buckets   map[string]*bucket
	lastSweep time.Time
	now       func() time.Time
}

// NewRateLimiter allows ratePerSecond calls per caller with bursts of burst. Zero or negative values allow everything.
func NewRateLimiter(ratePerSecond float64, burst int) *RateLimiter {
	return &RateLimiter{
		rate:    ratePerSecond,
		burst:   float64(burst),
		buckets: make(map[string]*bucket),
		now:     time.Now,
	}
}

// Allow spends one token of key's bucket or returns *domain.RateLimitError with RetryAfter.
func (rl *RateLimiter) Allow(key string) error {
	if rl == nil || rl.rate <= 0 || rl.burst <= 0 {
		return nil
	}
	rl.mu.Lock()
	defer rl.mu.Unlock()

	now := rl.now()
	rl.sweep(now)
	b := rl.buckets[key]
	if b == nil {
		b = &bucket{tokens: rl.burst, last: now}
		rl.buckets[key] = b
	}
	if elapsed := now.Sub(b.last).Seconds(); elapsed > 0 {
		b.tokens = min(rl.burst, b.tokens+elapsed*rl.rate)
		b.last = now
	}
	if b.tokens >= 1 {
		b.tokens--
		return nil
	}
	retryAfter := max(time.Millisecond, time.Duration((1-b.tokens)/rl.rate*float64(time.Second)))
	return &domain.RateLimitError{RetryAfter: retryAfter, Message: "요청이 너무 잦습니다. 잠시 뒤에 다시 해 주세요"}
}

// sweep drops buckets that have been idle long enough to have refilled. Caller holds rl.mu.
func (rl *RateLimiter) sweep(now time.Time) {
	if now.Sub(rl.lastSweep) < sweepEvery {
		return
	}
	rl.lastSweep = now
	for key, b := range rl.buckets {
		if now.Sub(b.last) > idleBucketTTL {
			delete(rl.buckets, key)
		}
	}
}

// VisitorKey names who a request came from. IPv6 hands every home a whole /64, so that counts as one visitor.
func VisitorKey(remoteAddr string) string {
	host, _, err := net.SplitHostPort(remoteAddr)
	if err != nil {
		host = remoteAddr
	}
	ip, err := netip.ParseAddr(host)
	if err != nil {
		return host
	}
	if ip = ip.Unmap(); ip.Is6() {
		return netip.PrefixFrom(ip, 64).Masked().String()
	}
	return ip.String()
}
