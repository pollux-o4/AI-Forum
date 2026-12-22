package llm

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"ai-forum/internal/domain"
)

const testKey = "sk-test-key-123"

// captured is what a stub server saw in one request.
type captured struct{ path, url, header, body string }

var testSchema = json.RawMessage(`{"type":"object","additionalProperties":false,"required":["ok"],"properties":{"ok":{"type":"boolean"}}}`)

func testPrompt() domain.Prompt {
	return domain.Prompt{Engine: domain.EngineLight, System: "sys", User: "hi", Schema: testSchema, MaxTokens: 100}
}

func reply(status int, body string) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}
}

func serve(t *testing.T, h http.HandlerFunc) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return srv
}

func TestProviderRequestsAndResponses(t *testing.T) {
	t.Parallel()
	const okJSON = `{"ok":true}`
	tests := []struct {
		name       string
		mk         func(base string) provider
		response   string
		wantPath   string
		wantHeader string
		wantValue  string
		wantBody   []string
		forbidBody []string
	}{
		{
			name: "anthropic",
			mk: func(base string) provider {
				return &anthropicProvider{key: testKey, baseURL: base, models: anthropicModels}
			},
			response:   `{"stop_reason":"end_turn","content":[{"type":"text","text":"{\"ok\":true}"}],"usage":{"input_tokens":3,"output_tokens":4}}`,
			wantPath:   "/v1/messages",
			wantHeader: "x-api-key",
			wantValue:  testKey,
			wantBody:   []string{`"model":"claude-haiku-5-5"`, `"output_config":{"format":{"type":"json_schema","schema":`, `"additionalProperties":false`},
		},
		{
			name:       "openai",
			mk:         func(base string) provider { return &openaiProvider{key: testKey, baseURL: base, models: openaiModels} },
			response:   `{"status":"completed","output":[{"type":"message","content":[{"type":"output_text","text":"{\"ok\":true}"}]}],"usage":{"input_tokens":3,"output_tokens":4}}`,
			wantPath:   "/v1/responses",
			wantHeader: "Authorization",
			wantValue:  "Bearer " + testKey,
			wantBody:   []string{`"model":"gpt-6-luna"`, `"text":{"format":{"type":"json_schema","name":"answer","schema":`, `"strict":true`},
		},
		{
			name:       "gemini",
			mk:         func(base string) provider { return &geminiProvider{key: testKey, baseURL: base, models: geminiModels} },
			response:   `{"candidates":[{"content":{"parts":[{"text":"{\"ok\":true}"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":3,"candidatesTokenCount":4}}`,
			wantPath:   "/v1beta/models/gemini-3.1-flash-lite:generateContent",
			wantHeader: "x-goog-api-key",
			wantValue:  testKey,
			wantBody:   []string{`"responseMimeType":"application/json"`, `"responseJsonSchema":`},
			forbidBody: []string{`additionalProperties`},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			seen := make(chan captured, 1)
			srv := serve(t, func(w http.ResponseWriter, r *http.Request) {
				body, _ := io.ReadAll(r.Body)
				seen <- captured{path: r.URL.Path, url: r.URL.String(), header: r.Header.Get(tt.wantHeader), body: string(body)}
				_, _ = w.Write([]byte(tt.response))
			})
			pool := newPool(srv.Client(), tt.mk(srv.URL))
			c, err := pool.Complete(t.Context(), testPrompt())
			got := <-seen
			gotPath, gotURL, gotHeader, gotBody := got.path, got.url, got.header, got.body
			if err != nil {
				t.Fatalf("Complete: %v", err)
			}
			if string(c.JSON) != okJSON || c.Tokens != 7 {
				t.Fatalf("completion = %s tokens=%d, want %s tokens=7", c.JSON, c.Tokens, okJSON)
			}
			if gotPath != tt.wantPath {
				t.Errorf("path = %q, want %q", gotPath, tt.wantPath)
			}
			if gotHeader != tt.wantValue {
				t.Errorf("%s header mismatch", tt.wantHeader)
			}
			if strings.Contains(gotURL, testKey) {
				t.Errorf("key leaked into URL")
			}
			for _, want := range tt.wantBody {
				if !strings.Contains(gotBody, want) {
					t.Errorf("body lacks %s", want)
				}
			}
			for _, bad := range tt.forbidBody {
				if strings.Contains(gotBody, bad) {
					t.Errorf("body contains unsupported keyword %s", bad)
				}
			}
		})
	}
}

func TestFailoverToNextProvider(t *testing.T) {
	t.Parallel()
	var goodHits atomic.Int32
	bad := serve(t, reply(http.StatusInternalServerError, "boom"))
	good := serve(t, func(w http.ResponseWriter, _ *http.Request) {
		goodHits.Add(1)
		_, _ = w.Write([]byte(`{"status":"completed","output":[{"type":"message","content":[{"type":"output_text","text":"{\"ok\":true}"}]}]}`))
	})
	pool := newPool(bad.Client(),
		&anthropicProvider{key: testKey, baseURL: bad.URL, models: anthropicModels},
		&openaiProvider{key: testKey, baseURL: good.URL, models: openaiModels})
	if _, err := pool.Complete(t.Context(), testPrompt()); err != nil {
		t.Fatalf("Complete: %v", err)
	}
	if goodHits.Load() != 1 {
		t.Fatalf("fallback provider hits = %d, want 1", goodHits.Load())
	}
}

func TestRateLimitIsTyped(t *testing.T) {
	t.Parallel()
	srv := serve(t, func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Retry-After", "7")
		w.WriteHeader(http.StatusTooManyRequests)
	})
	pool := newPool(srv.Client(), &geminiProvider{key: testKey, baseURL: srv.URL, models: geminiModels})
	_, err := pool.Complete(t.Context(), testPrompt())
	var rl *domain.RateLimitError
	if !errors.As(err, &rl) {
		t.Fatalf("err = %v, want *domain.RateLimitError", err)
	}
	if rl.RetryAfter != 7*time.Second {
		t.Fatalf("RetryAfter = %v, want 7s", rl.RetryAfter)
	}
}

func TestTruncationAndRefusalAreErrors(t *testing.T) {
	t.Parallel()
	tests := []struct {
		name string
		mk   func(base string) provider
		body string
		want error
	}{
		{"anthropic truncated", func(b string) provider { return &anthropicProvider{key: testKey, baseURL: b, models: anthropicModels} },
			`{"stop_reason":"max_tokens","content":[{"type":"text","text":"{"}]}`, errTruncated},
		{"openai truncated", func(b string) provider { return &openaiProvider{key: testKey, baseURL: b, models: openaiModels} },
			`{"status":"incomplete","incomplete_details":{"reason":"max_output_tokens"},"output":[]}`, errTruncated},
		{"gemini truncated", func(b string) provider { return &geminiProvider{key: testKey, baseURL: b, models: geminiModels} },
			`{"candidates":[{"content":{"parts":[{"text":"{"}]},"finishReason":"MAX_TOKENS"}]}`, errTruncated},
		{"anthropic refusal", func(b string) provider { return &anthropicProvider{key: testKey, baseURL: b, models: anthropicModels} },
			`{"stop_reason":"refusal","content":[]}`, errRefused},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			srv := serve(t, reply(http.StatusOK, tt.body))
			_, err := newPool(srv.Client(), tt.mk(srv.URL)).Complete(t.Context(), testPrompt())
			if !errors.Is(err, tt.want) {
				t.Fatalf("err = %v, want %v", err, tt.want)
			}
		})
	}
}

func TestErrorsNeverContainKeyOrRawBody(t *testing.T) {
	t.Parallel()
	srv := serve(t, reply(http.StatusUnauthorized, "echo "+testKey+" secret body"))
	_, err := newPool(srv.Client(), &openaiProvider{key: testKey, baseURL: srv.URL, models: openaiModels}).
		Complete(t.Context(), testPrompt())
	if err == nil {
		t.Fatal("want error")
	}
	if strings.Contains(err.Error(), testKey) || strings.Contains(err.Error(), "secret body") {
		t.Fatalf("error leaks key or body: %v", err)
	}
	if !strings.Contains(err.Error(), "openai") || !strings.Contains(err.Error(), "401") {
		t.Fatalf("error lacks provider or status: %v", err)
	}
}

func TestCancelledContextStopsBeforeRequests(t *testing.T) {
	t.Parallel()
	var hits atomic.Int32
	srv := serve(t, func(w http.ResponseWriter, _ *http.Request) { hits.Add(1) })
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	pool := newPool(srv.Client(), &anthropicProvider{key: testKey, baseURL: srv.URL, models: anthropicModels})
	if _, err := pool.Complete(ctx, testPrompt()); !errors.Is(err, context.Canceled) {
		t.Fatalf("err = %v, want context.Canceled", err)
	}
	if hits.Load() != 0 {
		t.Fatalf("requests sent after cancel: %d", hits.Load())
	}
}

func TestFromEnv(t *testing.T) {
	t.Parallel()
	if FromEnv(func(string) string { return "" }) != nil {
		t.Fatal("want nil without keys")
	}
	env := map[string]string{
		"GEMINI_API_KEY":           testKey,
		"ANTHROPIC_API_KEY":        testKey,
		"AIFORUM_ANTHROPIC_MODELS": "a-light, a-std ,a-deep",
		"AIFORUM_GEMINI_MODELS":    "only,two",
	}
	pool := FromEnv(func(k string) string { return env[k] })
	if got := strings.Join(pool.Names(), ","); got != "anthropic,gemini" {
		t.Fatalf("Names = %s, want anthropic,gemini", got)
	}
	a := pool.providers[0].(*anthropicProvider)
	if a.models != [3]string{"a-light", "a-std", "a-deep"} {
		t.Fatalf("anthropic models = %v", a.models)
	}
	if g := pool.providers[1].(*geminiProvider); g.models != geminiModels {
		t.Fatalf("malformed override must keep defaults, got %v", g.models)
	}
}
