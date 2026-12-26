package localai

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"strings"
	"sync"
	"time"

	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

const (
	maxOutputBytes = 4 << 20
	maxConcurrent  = 3
	runTimeout     = 4 * time.Minute
	waitDelay      = 5 * time.Second
)

type entry struct {
	drv     driver
	path    string
	trouble *Failure // why it is not ready
	// unproven is true until the program has answered or failed once.
	unproven bool
}

// Pool runs the AI programs of this PC (ADR-0029).
type Pool struct {
	mu       sync.RWMutex
	entries  []*entry
	env      []string
	sem      chan struct{}
	checking chan struct{} // closed when the running check ends; nil when there is none
}

var (
	_ app.LocalAIs     = (*Pool)(nil)
	_ domain.Completer = (*Pool)(nil)
)

// Find looks for the programs. Until Check has asked them, they count as ready but unproven.
func Find(lookPath func(string) (string, error), environ []string) *Pool {
	drivers := []driver{claudeDriver{}, codexDriver{}}
	var entries []*entry
	for _, d := range drivers {
		p, err := lookPath(d.bin())
		if err != nil || p == "" {
			continue
		}
		entries = append(entries, &entry{drv: d, path: p, unproven: true})
	}
	return &Pool{
		entries: entries,
		env:     filterEnv(environ),
		sem:     make(chan struct{}, maxConcurrent),
	}
}

// Apps returns a snapshot of discovered apps in fixed order.
func (p *Pool) Apps() []app.LocalApp {
	p.mu.RLock()
	defer p.mu.RUnlock()
	out := make([]app.LocalApp, len(p.entries))
	for i, e := range p.entries {
		out[i] = app.LocalApp{ID: e.drv.id(), Name: e.drv.name(), Ready: e.trouble == nil, Checking: e.unproven || p.checking != nil}
		if e.trouble != nil {
			out[i].Problem = e.trouble.Reason
			if e.trouble.SignedOut {
				out[i].Login = e.drv.login()
			}
		}
	}
	return out
}

// Check asks every program for one word, because only an answer proves that its login still works.
// Callers that come meanwhile wait for the same check.
func (p *Pool) Check(ctx context.Context) {
	p.mu.Lock()
	if running := p.checking; running != nil {
		p.mu.Unlock()
		select {
		case <-running:
		case <-ctx.Done():
		}
		return
	}
	done := make(chan struct{})
	p.checking = done
	p.mu.Unlock()
	defer func() {
		p.mu.Lock()
		p.checking = nil
		p.mu.Unlock()
		close(done)
	}()

	probe := domain.Prompt{
		System:  "Reply with {\"ok\":true}.",
		User:    "ping",
		Schema:  json.RawMessage(`{"type":"object","properties":{"ok":{"type":"boolean"}},"required":["ok"],"additionalProperties":false}`),
		Offline: true,
	}
	var wg sync.WaitGroup
	for _, e := range p.entries {
		wg.Go(func() {
			_, err := p.run(ctx, e, probe)
			var trouble *Failure
			switch {
			case !errors.As(err, &trouble): // answered, or nobody waits for the check any more
			case trouble.Busy:
				p.proven(e, nil) // it was let in, so its login works
			default:
				p.proven(e, trouble)
			}
		})
	}
	wg.Wait()
}

// Complete picks a ready app by Seat and fails over to remaining ready apps.
func (p *Pool) Complete(ctx context.Context, prompt domain.Prompt) (domain.Completion, error) {
	ready := p.readyEntries()
	n := len(ready)
	if n == 0 {
		return domain.Completion{}, domain.ErrHostedUnavailable
	}
	start := ((prompt.Seat % n) + n) % n
	var errs []error
	for i := range n {
		if err := ctx.Err(); err != nil {
			return domain.Completion{}, err
		}
		c, err := p.run(ctx, ready[(start+i)%n], prompt)
		if err == nil {
			return c, nil
		}
		if errors.Is(err, context.Canceled) {
			return domain.Completion{}, err
		}
		errs = append(errs, err)
	}
	return domain.Completion{}, errors.Join(errs...)
}

// Ask runs the prompt only on the specified app without failing over.
func (p *Pool) Ask(ctx context.Context, appID string, prompt domain.Prompt) (domain.Completion, error) {
	p.mu.RLock()
	var target *entry
	for _, e := range p.entries {
		if e.drv.id() == appID {
			target = e
			break
		}
	}
	p.mu.RUnlock()
	if target == nil {
		return domain.Completion{}, domain.ErrHostedUnavailable
	}
	return p.run(ctx, target, prompt)
}

func (p *Pool) readyEntries() []*entry {
	p.mu.RLock()
	defer p.mu.RUnlock()
	var out []*entry
	for _, e := range p.entries {
		if e.trouble == nil {
			out = append(out, e)
		}
	}
	return out
}

func (p *Pool) proven(e *entry, trouble *Failure) {
	p.mu.Lock()
	defer p.mu.Unlock()
	e.trouble, e.unproven = trouble, false
}

func (p *Pool) run(ctx context.Context, e *entry, prompt domain.Prompt) (domain.Completion, error) {
	select {
	case p.sem <- struct{}{}:
		defer func() { <-p.sem }()
	case <-ctx.Done():
		return domain.Completion{}, ctx.Err()
	}

	dir, err := os.MkdirTemp("", "localai-*")
	if err != nil {
		return domain.Completion{}, classify(e.drv.name(), err)
	}
	defer func() { _ = os.RemoveAll(dir) }()

	args, outFile, err := e.drv.prepare(dir, prompt)
	if err != nil {
		return domain.Completion{}, classify(e.drv.name(), err)
	}

	rctx, cancel := context.WithTimeout(ctx, runTimeout)
	defer cancel()

	cmd := exec.CommandContext(rctx, e.path, args...)
	cmd.Dir = dir
	cmd.Env = p.env
	cmd.WaitDelay = waitDelay
	cmd.Stdin = strings.NewReader(prompt.System + "\n\n" + prompt.User)
	stdout := &limitedBuffer{limit: maxOutputBytes}
	stderr := &limitedBuffer{limit: maxOutputBytes}
	cmd.Stdout = stdout
	cmd.Stderr = stderr
	prepareProc(cmd)

	runErr := cmd.Run()
	if errors.Is(ctx.Err(), context.Canceled) {
		return domain.Completion{}, ctx.Err()
	}
	if errors.Is(rctx.Err(), context.DeadlineExceeded) {
		return domain.Completion{}, &Failure{Reason: e.drv.name() + "가 제시간에 답하지 못했어요.", cause: rctx.Err()}
	}
	answer, err := e.drv.parse(stdout.buf.Bytes(), outFile)
	if err != nil || runErr != nil {
		fail := classify(e.drv.name(), errors.Join(err, runErr, errors.New(errorLines(stderr.String()))))
		if fail.SignedOut || fail.OverLimit {
			p.proven(e, fail)
		}
		return domain.Completion{}, fail
	}
	p.proven(e, nil)
	return answer, nil
}
