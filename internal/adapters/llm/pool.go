package llm

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"ai-forum/internal/domain"
)

const (
	maxResponseBytes = 1 << 20
	requestTimeout   = 60 * time.Second
)

// Pool implements domain.Completer over several providers. A seat always starts on the same
// provider, so one speaker keeps one model family; a failure moves on to the next provider.
type Pool struct {
	client    *http.Client
	providers []provider
}

// FromEnv returns nil when no provider key is set.
func FromEnv(getenv func(string) string) *Pool {
	var ps []provider
	if key := getenv("ANTHROPIC_API_KEY"); key != "" {
		ps = append(ps, &anthropicProvider{key: key, baseURL: anthropicBaseURL,
			models: modelList(getenv, "AIFORUM_ANTHROPIC_MODELS", anthropicModels)})
	}
	if key := getenv("OPENAI_API_KEY"); key != "" {
		ps = append(ps, &openaiProvider{key: key, baseURL: openaiBaseURL,
			models: modelList(getenv, "AIFORUM_OPENAI_MODELS", openaiModels)})
	}
	if key := getenv("GEMINI_API_KEY"); key != "" {
		ps = append(ps, &geminiProvider{key: key, baseURL: geminiBaseURL,
			models: modelList(getenv, "AIFORUM_GEMINI_MODELS", geminiModels)})
	}
	if len(ps) == 0 {
		return nil
	}
	return newPool(&http.Client{Timeout: requestTimeout}, ps...)
}

func newPool(client *http.Client, ps ...provider) *Pool {
	return &Pool{client: client, providers: ps}
}

// Names lists the configured providers in failover order.
func (p *Pool) Names() []string {
	names := make([]string, 0, len(p.providers))
	for _, prov := range p.providers {
		names = append(names, prov.name())
	}
	return names
}

// Complete tries the seat's provider first, then each other provider once.
func (p *Pool) Complete(ctx context.Context, prompt domain.Prompt) (domain.Completion, error) {
	if len(prompt.Schema) == 0 {
		return domain.Completion{}, errors.New("llm: prompt has no schema")
	}
	n := len(p.providers)
	if n == 0 {
		return domain.Completion{}, domain.ErrHostedUnavailable
	}
	start := ((prompt.Seat % n) + n) % n
	var errs []error
	for i := range n {
		if err := ctx.Err(); err != nil {
			errs = append(errs, err)
			break
		}
		c, err := p.try(ctx, p.providers[(start+i)%n], prompt)
		if err == nil {
			return c, nil
		}
		errs = append(errs, err)
	}
	return domain.Completion{}, errors.Join(errs...)
}

func (p *Pool) try(ctx context.Context, prov provider, prompt domain.Prompt) (domain.Completion, error) {
	name := prov.name()
	req, err := prov.build(ctx, prompt)
	if err != nil {
		return domain.Completion{}, fmt.Errorf("%s: %w", name, err)
	}
	resp, err := p.client.Do(req)
	if err != nil {
		return domain.Completion{}, fmt.Errorf("%s: request failed: %w", name, err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes+1))
	if err != nil {
		return domain.Completion{}, fmt.Errorf("%s: read response: %w", name, err)
	}
	if len(body) > maxResponseBytes {
		return domain.Completion{}, fmt.Errorf("%s: response exceeds %d bytes", name, maxResponseBytes)
	}
	if resp.StatusCode == http.StatusTooManyRequests {
		return domain.Completion{}, &domain.RateLimitError{
			RetryAfter: retryAfter(resp.Header.Get("Retry-After")),
			Message:    name,
		}
	}
	if resp.StatusCode/100 != 2 {
		return domain.Completion{}, fmt.Errorf("%s: HTTP %d", name, resp.StatusCode)
	}
	c, err := prov.parse(body)
	if err != nil {
		return domain.Completion{}, fmt.Errorf("%s: %w", name, err)
	}
	return c, nil
}

// retryAfter reads the delay in seconds or as an HTTP date.
func retryAfter(v string) time.Duration {
	if s, err := strconv.Atoi(v); err == nil && s >= 0 {
		return time.Duration(s) * time.Second
	}
	if t, err := http.ParseTime(v); err == nil {
		return max(0, time.Until(t))
	}
	return 0
}

// modelList reads "light,standard,deep" from the environment; anything malformed keeps the defaults.
func modelList(getenv func(string) string, key string, defaults [3]string) [3]string {
	parts := strings.Split(getenv(key), ",")
	if len(parts) != 3 {
		return defaults
	}
	var out [3]string
	for i, s := range parts {
		s = strings.TrimSpace(s)
		if s == "" {
			return defaults
		}
		out[i] = s
	}
	return out
}
