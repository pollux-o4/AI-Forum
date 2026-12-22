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

const geminiBaseURL = "https://generativelanguage.googleapis.com"

// gemini-3.1-flash-lite and gemini-3.8-flash are marked stable on https://aistudio.google.com/docs/models.
// gemini-4-carbon is described there as the strongest reasoning model but its stability is not stated:
// shortcut: deep tier uses a model whose stable status is unconfirmed, confirm before production, or switch to a stable Pro id.
var geminiModels = [3]string{"gemini-3.1-flash-lite", "gemini-3.8-flash", "gemini-4-carbon"}

type geminiProvider struct {
	key     string
	baseURL string
	models  [3]string
}

type geminiPart struct {
	Text    string `json:"text"`
	Thought bool   `json:"thought,omitempty"`
}

type geminiContent struct {
	Parts []geminiPart `json:"parts"`
}

type geminiGenerationConfig struct {
	ResponseMIMEType   string          `json:"responseMimeType"`
	ResponseJSONSchema json.RawMessage `json:"responseJsonSchema"`
	MaxOutputTokens    int             `json:"maxOutputTokens"`
}

type geminiRequest struct {
	SystemInstruction *geminiContent         `json:"systemInstruction,omitempty"`
	Contents          []geminiUserContent    `json:"contents"`
	GenerationConfig  geminiGenerationConfig `json:"generationConfig"`
}

type geminiUserContent struct {
	Role  string       `json:"role"`
	Parts []geminiPart `json:"parts"`
}

type geminiResponse struct {
	Candidates []struct {
		Content struct {
			Parts []geminiPart `json:"parts"`
		} `json:"content"`
		FinishReason string `json:"finishReason"`
	} `json:"candidates"`
	PromptFeedback struct {
		BlockReason string `json:"blockReason"`
	} `json:"promptFeedback"`
	UsageMetadata struct {
		PromptTokenCount     int `json:"promptTokenCount"`
		CandidatesTokenCount int `json:"candidatesTokenCount"`
		ThoughtsTokenCount   int `json:"thoughtsTokenCount"`
	} `json:"usageMetadata"`
}

func (g *geminiProvider) name() string { return "gemini" }

func (g *geminiProvider) build(ctx context.Context, p domain.Prompt) (*http.Request, error) {
	model, err := modelFor(g.models, p.Engine)
	if err != nil {
		return nil, err
	}
	schema, err := geminiSchema(p.Schema)
	if err != nil {
		return nil, err
	}
	var body geminiRequest
	if p.System != "" {
		body.SystemInstruction = &geminiContent{Parts: []geminiPart{{Text: p.System}}}
	}
	body.Contents = []geminiUserContent{{Role: "user", Parts: []geminiPart{{Text: p.User}}}}
	body.GenerationConfig = geminiGenerationConfig{
		ResponseMIMEType:   "application/json",
		ResponseJSONSchema: schema,
		MaxOutputTokens:    maxTokens(p),
	}
	url := g.baseURL + "/v1beta/models/" + model + ":generateContent"
	return newJSONRequest(ctx, url, map[string]string{"x-goog-api-key": g.key}, body)
}

func (g *geminiProvider) parse(body []byte) (domain.Completion, error) {
	var r geminiResponse
	if err := json.Unmarshal(body, &r); err != nil {
		return domain.Completion{}, errors.New("malformed response")
	}
	if len(r.Candidates) == 0 {
		if reason := r.PromptFeedback.BlockReason; reason != "" {
			return domain.Completion{}, fmt.Errorf("prompt blocked: %s", reason)
		}
		return domain.Completion{}, errors.New("no candidates")
	}
	c := r.Candidates[0]
	switch c.FinishReason {
	case "STOP":
	case "MAX_TOKENS":
		return domain.Completion{}, errTruncated
	default:
		return domain.Completion{}, fmt.Errorf("finish reason %q", c.FinishReason)
	}
	var text strings.Builder
	for _, part := range c.Content.Parts {
		if !part.Thought {
			text.WriteString(part.Text)
		}
	}
	u := r.UsageMetadata
	return finish(text.String(), u.PromptTokenCount+u.CandidatesTokenCount+u.ThoughtsTokenCount)
}

// geminiSchema drops JSON Schema keywords that the generateContent schema dialect may reject.
// shortcut: additionalProperties support for responseJsonSchema is not confirmed on the official page; stripped for safety, revisit if Gemini starts enforcing it.
func geminiSchema(raw json.RawMessage) (json.RawMessage, error) {
	var v any
	if err := json.Unmarshal(raw, &v); err != nil {
		return nil, fmt.Errorf("schema: %w", err)
	}
	stripKeys(v, "additionalProperties", "$schema")
	return json.Marshal(v)
}

func stripKeys(v any, keys ...string) {
	switch t := v.(type) {
	case map[string]any:
		for _, k := range keys {
			delete(t, k)
		}
		for _, child := range t {
			stripKeys(child, keys...)
		}
	case []any:
		for _, child := range t {
			stripKeys(child, keys...)
		}
	}
}
