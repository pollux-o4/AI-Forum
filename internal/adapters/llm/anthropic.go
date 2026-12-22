package llm

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"ai-forum/internal/domain"
)

const (
	anthropicBaseURL = "https://api.anthropic.com"
	// Structured outputs use output_config.format; this version string is the one the official example sends.
	anthropicVersion = "2026-10-21"
)

// Verified against https://platform.claude.com/docs/en/build-with-claude/structured-outputs (supportedModels).
var anthropicModels = [3]string{"claude-haiku-5-5", "claude-sonnet-5-6", "claude-opus-5-6"}

type anthropicProvider struct {
	key     string
	baseURL string
	models  [3]string
}

type anthropicOutputFormat struct {
	Type   string          `json:"type"`
	Schema json.RawMessage `json:"schema"`
}

type anthropicRequest struct {
	Model        string        `json:"model"`
	MaxTokens    int           `json:"max_tokens"`
	System       string        `json:"system,omitempty"`
	Messages     []chatMessage `json:"messages"`
	OutputConfig struct {
		Format anthropicOutputFormat `json:"format"`
	} `json:"output_config"`
}

type anthropicResponse struct {
	Content []struct {
		Type string `json:"type"`
		Text string `json:"text"`
	} `json:"content"`
	StopReason string `json:"stop_reason"`
	Usage      struct {
		InputTokens  int `json:"input_tokens"`
		OutputTokens int `json:"output_tokens"`
	} `json:"usage"`
}

func (a *anthropicProvider) name() string { return "anthropic" }

func (a *anthropicProvider) build(ctx context.Context, p domain.Prompt) (*http.Request, error) {
	model, err := modelFor(a.models, p.Engine)
	if err != nil {
		return nil, err
	}
	var body anthropicRequest
	body.Model = model
	body.MaxTokens = maxTokens(p)
	body.System = p.System
	body.Messages = []chatMessage{{Role: "user", Content: p.User}}
	body.OutputConfig.Format = anthropicOutputFormat{Type: "json_schema", Schema: p.Schema}
	headers := map[string]string{"x-api-key": a.key, "anthropic-version": anthropicVersion}
	return newJSONRequest(ctx, a.baseURL+"/v1/messages", headers, body)
}

func (a *anthropicProvider) parse(body []byte) (domain.Completion, error) {
	var r anthropicResponse
	if err := json.Unmarshal(body, &r); err != nil {
		return domain.Completion{}, errors.New("malformed response")
	}
	switch r.StopReason {
	case "end_turn":
	case "max_tokens":
		return domain.Completion{}, errTruncated
	case "refusal":
		return domain.Completion{}, errRefused
	default:
		return domain.Completion{}, fmt.Errorf("stop reason %q", r.StopReason)
	}
	var text strings.Builder
	for _, b := range r.Content {
		if b.Type == "text" {
			text.WriteString(b.Text)
		}
	}
	return finish(text.String(), r.Usage.InputTokens+r.Usage.OutputTokens)
}
