package sqlite

import (
	"sync"

	"ai-forum/internal/domain"
)

// maxCachedTimelines bounds the memory; a forum pushed out is simply read from disk again.
const maxCachedTimelines = 64

// timelineCache keeps the speeches already read. It holds only an unbroken run from seq 1, so the
// speech with seq n sits at n-1 and a gap can never hide a speech that arrives late.
type timelineCache struct {
	mu     sync.Mutex
	forums map[string][]domain.StageEvent
}

// of returns a run that is never written again. extend may append behind it, out of its reach.
func (c *timelineCache) of(sessionID string) []domain.StageEvent {
	c.mu.Lock()
	defer c.mu.Unlock()
	run := c.forums[sessionID]
	return run[:len(run):len(run)]
}

func (c *timelineCache) extend(sessionID string, fresh []domain.StageEvent) {
	if len(fresh) == 0 {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	run, cached := c.forums[sessionID]
	for _, ev := range fresh {
		if ev.Seq == int64(len(run))+1 {
			run = append(run, ev)
		}
	}
	if c.forums == nil {
		c.forums = make(map[string][]domain.StageEvent)
	}
	if !cached && len(c.forums) >= maxCachedTimelines {
		for other := range c.forums {
			delete(c.forums, other)
			break
		}
	}
	c.forums[sessionID] = run
}

func (c *timelineCache) delete(sessionID string) {
	c.mu.Lock()
	delete(c.forums, sessionID)
	c.mu.Unlock()
}
