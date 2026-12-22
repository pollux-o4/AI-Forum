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

const openaiBaseURL = "https://api.openai.com"

// Taken from https://developers.openai.com/api/docs/models; no id outside that page is used.
var openaiModels = [3]string{"gpt-6-luna", "gpt-6.2-sol", "gpt-6.3-astra"}

type openaiProvider struct {
	key     string
	baseURL string
	models  [3]string
}

type openaiFormat struct {
	Type   string          `json:"type"`
	Name   string          `json:"name"`
	Schema json.RawMessage `json:"schema"`
	Strict bool            `json:"strict"`
}

type openaiRequest struct {
	Model           string        `json:"model"`
	Input           []chatMessage `json:"input"`
	MaxOutputTokens int           `json:"max_output_tokens"`
	// Not stored on OpenAI's side: forum speeches are not kept there.
	Store bool `json:"store"`
	Text  struct {
		Format openaiFormat `json:"format"`
	} `json:"text"`
}

type openaiResponse struct {
	Status            string `json:"status"`
	IncompleteDetails struct {
		Reason string `json:"reason"`
	} `json:"incomplete_details"`
	Output []struct {
		Type    string `json:"type"`
		Content []struct {
			Type    string `json:"type"`
			Text    string `json:"text"`
			Refusal string `json:"refusal"`
		} `json:"content"`
	} `json:"output"`
	Usage struct {
		InputTokens  int `json:"input_tokens"`
		OutputTokens int `json:"output_tokens"`
	} `json:"usage"`
}

func (o *openaiProvider) name() string { return "openai" }

func (o *openaiProvider) build(ctx context.Context, p domain.Prompt) (*http.Request, error) {
	model, err := modelFor(o.models, p.Engine)
	if err != nil {
		return nil, err
	}
	var body openaiRequest
	body.Model = model
	body.Input = []chatMessage{{Role: "system", Content: p.System}, {Role: "user", Content: p.User}}
	body.MaxOutputTokens = maxTokens(p)
	body.Text.Format = openaiFormat{Type: "json_schema", Name: "answer", Schema: p.Schema, Strict: true}
	headers := map[string]string{"Authorization": "Bearer " + o.key}
	return newJSONRequest(ctx, o.baseURL+"/v1/responses", headers, body)
}

func (o *openaiProvider) parse(body []byte) (domain.Completion, error) {
	var r openaiResponse
	if err := json.Unmarshal(body, &r); err != nil {
		return domain.Completion{}, errors.New("malformed response")
	}
	switch r.Status {
	case "completed":
	case "incomplete":
		if r.IncompleteDetails.Reason == "max_output_tokens" {
			return domain.Completion{}, errTruncated
		}
		return domain.Completion{}, fmt.Errorf("incomplete response: %s", r.IncompleteDetails.Reason)
	default:
		return domain.Completion{}, fmt.Errorf("status %q", r.Status)
	}
	var text strings.Builder
	for _, item := range r.Output {
		if item.Type != "message" {
			continue
		}
		for _, c := range item.Content {
			switch c.Type {
			case "refusal":
				return domain.Completion{}, errRefused
			case "output_text":
				text.WriteString(c.Text)
			}
		}
	}
	return finish(text.String(), r.Usage.InputTokens+r.Usage.OutputTokens)
}
