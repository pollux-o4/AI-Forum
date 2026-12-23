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

// All three are marked stable on their pages under https://aistudio.google.com/docs/models.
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
	var body geminiRequest
	if p.System != "" {
		body.SystemInstruction = &geminiContent{Parts: []geminiPart{{Text: p.System}}}
	}
	body.Contents = []geminiUserContent{{Role: "user", Parts: []geminiPart{{Text: p.User}}}}
	body.GenerationConfig = geminiGenerationConfig{
		ResponseMIMEType:   "application/json",
		ResponseJSONSchema: p.Schema,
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
