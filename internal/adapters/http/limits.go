package httpadapter

import (
	"net/http"
	"sync"

	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

// One visitor must not use up the single machine everyone shares (COST-002). People behind one
// office or carrier address count as one visitor, so a whole classroom arriving at once must fit.
const (
	newcomersPerSecond = 5.0 / 60
	newcomersBurst     = 300
	writesPerSecond    = 10
	writesBurst        = 600
	openStreamsLimit   = 200
)

type visitorLimits struct {
	newcomers *app.RateLimiter // accounts opened without signing up
	writes    *app.RateLimiter
	waits     *openStreams
}

func newVisitorLimits() visitorLimits {
	return visitorLimits{
		newcomers: app.NewRateLimiter(newcomersPerSecond, newcomersBurst),
		writes:    app.NewRateLimiter(writesPerSecond, writesBurst),
		waits:     newOpenStreams(openStreamsLimit),
	}
}

// openStreams counts the connections each visitor holds open.
type openStreams struct {
	mu    sync.Mutex
	limit int
	open  map[string]int
}

func newOpenStreams(limit int) *openStreams {
	return &openStreams{limit: limit, open: make(map[string]int)}
}

// enter reports false when the visitor holds too many already. Call leave when the connection ends.
func (s *openStreams) enter(r *http.Request) (leave func(), ok bool) {
	visitor := app.VisitorKey(r.RemoteAddr)
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.open[visitor] >= s.limit {
		return nil, false
	}
	s.open[visitor]++
	return func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		if s.open[visitor]--; s.open[visitor] == 0 {
			delete(s.open, visitor)
		}
	}, true
}

var errTooManyStreams = &domain.RateLimitError{Message: "동시에 연 화면이 너무 많아요"}
