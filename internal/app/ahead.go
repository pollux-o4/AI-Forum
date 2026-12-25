package app

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"slices"
	"sync"
)

// ahead runs work before its result is needed, once per question (FORUM-012). Asking for a question
// already under way joins it, so nothing is paid for twice; a caller that leaves loses nothing either.
type ahead[T any] struct {
	mu   sync.Mutex
	jobs map[string]*job[T]
}

type job[T any] struct {
	done   chan struct{}
	cancel context.CancelFunc
	value  T
	err    error
}

// question identifies work by everything it depends on. When any of it changes, so does the question,
// and an answer prepared for the old one is never used.
func question(parts ...any) string {
	raw, err := json.Marshal(parts)
	if err != nil {
		panic(err) // parts are domain values, which always encode
	}
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:])
}

// start begins the work unless it is already under way or done. A job that failed is tried again.
func (a *ahead[T]) start(key string, work func(context.Context) (T, error)) *job[T] {
	a.mu.Lock()
	defer a.mu.Unlock()
	if j, ok := a.jobs[key]; ok && !j.failed() {
		return j
	}
	ctx, cancel := context.WithCancel(context.Background())
	j := &job[T]{done: make(chan struct{}), cancel: cancel}
	if a.jobs == nil {
		a.jobs = make(map[string]*job[T])
	}
	a.jobs[key] = j
	go func() {
		defer cancel()
		defer close(j.done)
		j.value, j.err = work(ctx)
	}()
	return j
}

func (j *job[T]) failed() bool {
	select {
	case <-j.done:
		return j.err != nil
	default:
		return false
	}
}

// result waits for the answer, starting the work if nobody has.
func (a *ahead[T]) result(ctx context.Context, key string, work func(context.Context) (T, error)) (T, error) {
	j := a.start(key, work)
	select {
	case <-j.done:
		return j.value, j.err
	case <-ctx.Done():
		var none T
		return none, ctx.Err()
	}
}

// only drops every job whose question is no longer asked.
func (a *ahead[T]) only(keys ...string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	for key, j := range a.jobs {
		if !slices.Contains(keys, key) {
			j.cancel()
			delete(a.jobs, key)
		}
	}
}
