package httpadapter

import (
	"context"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

type submitQaRequest struct {
	IssueID string              `json:"issue_id,omitempty"`
	Kind    domain.QuestionKind `json:"kind"`
	Prompt  string              `json:"prompt"`
}

func (h *apiHandler) handleSubmitQa(w http.ResponseWriter, r *http.Request) {
	callJSON(h, w, r, http.StatusCreated, false, func(ctx context.Context, o *app.Orchestrator, r *http.Request, req submitQaRequest) (any, error) {
		prompt := strings.TrimSpace(req.Prompt)
		if prompt == "" {
			return nil, badRequestError{"prompt is required"}
		}
		sessionID := r.PathValue("id")
		item := domain.QaBoardItem{
			ID:            "qa-" + uuid.NewString(),
			SessionID:     sessionID,
			SchemaVersion: domain.SchemaVersion,
			IssueID:       req.IssueID,
			Kind:          req.Kind,
			Prompt:        prompt,
			Status:        domain.QaStatusOpen,
			CreatedAt:     time.Now().UTC().Format(time.RFC3339),
		}
		return o.SubmitQaItem(ctx, sessionID, item)
	})
}

type addQaContributionRequest struct {
	AuthorID string                  `json:"author_id,omitempty"`
	Kind     domain.ContributionKind `json:"kind"`
	Body     string                  `json:"body"`
}

func (h *apiHandler) handleAddQaContribution(w http.ResponseWriter, r *http.Request) {
	callJSON(h, w, r, http.StatusCreated, false, func(ctx context.Context, o *app.Orchestrator, r *http.Request, req addQaContributionRequest) (any, error) {
		body := strings.TrimSpace(req.Body)
		if body == "" {
			return nil, badRequestError{"body is required"}
		}
		authorID := strings.TrimSpace(req.AuthorID)
		if authorID == "" {
			authorID = "audience"
		}
		contrib := domain.AudienceContribution{
			ID:        "qac-" + uuid.NewString(),
			AuthorID:  authorID,
			Kind:      req.Kind,
			Body:      body,
			CreatedAt: time.Now().UTC().Format(time.RFC3339),
		}
		if err := o.AddQaContribution(ctx, r.PathValue("id"), r.PathValue("qaId"), contrib); err != nil {
			return nil, err
		}
		return contrib, nil
	})
}

type upvoteQaRequest struct {
	VoterID string `json:"voter_id,omitempty"`
	Delta   int    `json:"delta"`
}

func (h *apiHandler) handleUpvoteQa(w http.ResponseWriter, r *http.Request) {
	callJSON(h, w, r, http.StatusOK, false, func(ctx context.Context, o *app.Orchestrator, r *http.Request, req upvoteQaRequest) (any, error) {
		if req.Delta == 0 {
			req.Delta = 1
		}
		voterID := strings.TrimSpace(req.VoterID)
		if voterID == "" {
			voterID = "audience"
		}
		score, err := o.UpvoteQaItem(ctx, r.PathValue("id"), r.PathValue("qaId"), voterID, req.Delta)
		if err != nil {
			return nil, err
		}
		return map[string]any{"score": score}, nil
	})
}

type mergeQaRequest struct {
	SourceQaID string `json:"source_qa_id"`
}

func (h *apiHandler) handleMergeQa(w http.ResponseWriter, r *http.Request) {
	callJSON(h, w, r, http.StatusOK, false, func(ctx context.Context, o *app.Orchestrator, r *http.Request, req mergeQaRequest) (any, error) {
		if strings.TrimSpace(req.SourceQaID) == "" {
			return nil, badRequestError{"source_qa_id is required"}
		}
		return o.MergeQaItems(ctx, r.PathValue("id"), r.PathValue("qaId"), req.SourceQaID)
	})
}

func (h *apiHandler) handleDeferQa(w http.ResponseWriter, r *http.Request) {
	callJSON(h, w, r, http.StatusOK, true, func(ctx context.Context, o *app.Orchestrator, r *http.Request, _ struct{}) (any, error) {
		return o.DeferQaItem(ctx, r.PathValue("id"), r.PathValue("qaId"))
	})
}

type answerQaRequest struct {
	SpeakerID               string   `json:"speaker_id,omitempty"`
	ConventionAudit         string   `json:"convention_audit,omitempty"`
	TradeoffAnalysis        string   `json:"tradeoff_analysis,omitempty"`
	ElevatedSynthesis       string   `json:"elevated_synthesis,omitempty"`
	ReferencedContributions []string `json:"referenced_contributions,omitempty"`
}

func (h *apiHandler) handleAnswerQa(w http.ResponseWriter, r *http.Request) {
	callJSON(h, w, r, http.StatusOK, true, func(ctx context.Context, o *app.Orchestrator, r *http.Request, req answerQaRequest) (any, error) {
		if strings.TrimSpace(req.ElevatedSynthesis) == "" {
			// No prepared answer: the forum's own speaker answers.
			return o.RequestAnswer(ctx, r.PathValue("id"), r.PathValue("qaId"), req.SpeakerID)
		}
		ans := domain.HigherOrderAnswer{
			SpeakerID:               req.SpeakerID,
			ConventionAudit:         req.ConventionAudit,
			TradeoffAnalysis:        req.TradeoffAnalysis,
			ElevatedSynthesis:       req.ElevatedSynthesis,
			ReferencedContributions: req.ReferencedContributions,
			AnsweredAt:              time.Now().UTC().Format(time.RFC3339),
		}
		return o.AnswerQaItem(ctx, r.PathValue("id"), r.PathValue("qaId"), ans)
	})
}
