package llm

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"

	"ai-forum/internal/domain"
)

// provider adapts one vendor's wire format. It never performs I/O itself, so retries,
// failover and error mapping stay in Pool.
type provider interface {
	name() string
	build(ctx context.Context, prompt domain.Prompt) (*http.Request, error)
	parse(body []byte) (domain.Completion, error)
}

// defaultMaxTokens applies when a prompt leaves MaxTokens unset; Anthropic requires a value.
const defaultMaxTokens = 4096

var (
	errTruncated = errors.New("output truncated at max tokens")
	errRefused   = errors.New("model refused to answer")
)

// modelFor picks the model for an engine from a provider's [light, standard, deep] list.
func modelFor(models [3]string, e domain.Engine) (string, error) {
	switch e {
	case domain.EngineLight:
		return models[0], nil
	case domain.EngineStandard:
		return models[1], nil
	case domain.EngineDeep:
		return models[2], nil
	}
	return "", fmt.Errorf("no model for engine %q", e)
}

func maxTokens(p domain.Prompt) int {
	if p.MaxTokens > 0 {
		return p.MaxTokens
	}
	return defaultMaxTokens
}

// chatMessage is the role/content pair shared by Anthropic messages and OpenAI input items.
type chatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

// newJSONRequest keeps credentials in headers; the URL never carries them.
func newJSONRequest(ctx context.Context, url string, headers map[string]string, payload any) (*http.Request, error) {
	body, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	return req, nil
}

// finish accepts the model's text only when it is the JSON the prompt asked for.
func finish(text string, tokens int) (domain.Completion, error) {
	if !json.Valid([]byte(text)) {
		return domain.Completion{}, errors.New("output is not valid JSON")
	}
	return domain.Completion{JSON: json.RawMessage(text), Tokens: tokens}, nil
}
