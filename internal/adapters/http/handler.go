package httpadapter

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"net/http"
	"path"
	"strings"
	"time"

	"github.com/google/uuid"

	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

// PresetDTO decouples the HTTP adapter from mock presets while matching its JSON shape.
type PresetDTO struct {
	ID            string                 `json:"id"`
	Title         string                 `json:"title"`
	Topic         string                 `json:"topic"`
	Description   string                 `json:"description"`
	VenueTheme    domain.VenueTheme      `json:"venue_theme"`
	TensionAxes   []string               `json:"tension_axes"`
	CoreQuestions []string               `json:"core_questions"`
	Participants  []domain.Participant   `json:"participants"`
	DefaultFrame  domain.DiscussionFrame `json:"default_frame"`
	SeedQaItems   []domain.QaBoardItem   `json:"seed_qa_items"`
}

// HandlerOptions configures optional inbound adapters injected by the composition root.
type HandlerOptions struct {
	Hub         *Hub
	MCPHandler  http.Handler
	Presets     []PresetDTO
	BuildLineup func(topic string) []domain.Participant
}

// NewHandler wires inbound HTTP/API boundaries and SPA static fallback (ADR-0007, ADR-0008).
func NewHandler(svc *app.Service, staticFS fs.FS) http.Handler {
	return NewHandlerWithOptions(svc, staticFS, HandlerOptions{})
}

// NewHandlerWithOptions wires all REST API endpoints, WebSocket hub, MCP mount, and SPA fallback.
func NewHandlerWithOptions(svc *app.Service, staticFS fs.FS, opts HandlerOptions) http.Handler {
	mux := http.NewServeMux()
	h := &apiHandler{
		svc:  svc,
		opts: opts,
	}

	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, svc.Health())
	})
	mux.HandleFunc("GET /api/presets", h.handleListPresets)
	mux.HandleFunc("GET /api/sessions", h.handleListSessions)
	mux.HandleFunc("POST /api/sessions", h.handleCreateSession)
	mux.HandleFunc("GET /api/sessions/{id}/snapshot", h.handleGetSnapshot)
	mux.HandleFunc("POST /api/sessions/{id}/start", h.handleStartSession)
	mux.HandleFunc("POST /api/sessions/{id}/step", h.handleStepNext)
	mux.HandleFunc("POST /api/sessions/{id}/mode", h.handleSetMode)
	mux.HandleFunc("POST /api/sessions/{id}/intervene", h.handleIntervene)
	mux.HandleFunc("POST /api/sessions/{id}/qa", h.handleSubmitQa)
	mux.HandleFunc("POST /api/sessions/{id}/qa/{qaId}/contributions", h.handleAddQaContribution)
	mux.HandleFunc("POST /api/sessions/{id}/qa/{qaId}/upvote", h.handleUpvoteQa)
	mux.HandleFunc("POST /api/sessions/{id}/qa/{qaId}/merge", h.handleMergeQa)
	mux.HandleFunc("POST /api/sessions/{id}/qa/{qaId}/defer", h.handleDeferQa)
	mux.HandleFunc("POST /api/sessions/{id}/qa/{qaId}/answer", h.handleAnswerQa)
	mux.HandleFunc("GET /api/sessions/{id}/proceedings", h.handleProceedings)
	mux.HandleFunc("POST /api/sessions/{id}/spinoff", h.handleSpinOff)

	mux.HandleFunc("GET /ws/sessions/{id}", h.handleWS)

	if opts.MCPHandler != nil {
		mux.Handle("/mcp", opts.MCPHandler)
		mux.Handle("/mcp/", opts.MCPHandler)
	} else {
		mux.Handle("/mcp", http.NotFoundHandler())
		mux.Handle("/mcp/", http.NotFoundHandler())
	}

	mux.Handle("/api/", http.NotFoundHandler())
	mux.Handle("/ws/", http.NotFoundHandler())
	mux.Handle("/", spaHandler(staticFS))
	return mux
}

type apiHandler struct {
	svc  *app.Service
	opts HandlerOptions
}

func (h *apiHandler) orch(w http.ResponseWriter) *app.Orchestrator {
	o := h.svc.Orchestrator()
	if o == nil {
		writeError(w, http.StatusServiceUnavailable, "orchestrator not configured")
		return nil
	}
	return o
}

func (h *apiHandler) handleListPresets(w http.ResponseWriter, _ *http.Request) {
	presets := h.opts.Presets
	if presets == nil {
		presets = []PresetDTO{}
	}
	writeJSON(w, http.StatusOK, presets)
}

func (h *apiHandler) handleListSessions(w http.ResponseWriter, r *http.Request) {
	o := h.orch(w)
	if o == nil {
		return
	}
	sessions, err := o.ListSessions(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if sessions == nil {
		sessions = []domain.ForumSession{}
	}
	writeJSON(w, http.StatusOK, sessions)
}

type createSessionRequest struct {
	PresetID     string                `json:"preset_id,omitempty"`
	Topic        string                `json:"topic"`
	ControlMode  domain.ControlMode    `json:"control_mode,omitempty"`
	VenueTheme   domain.VenueTheme     `json:"venue_theme,omitempty"`
	Participants []domain.Participant  `json:"participants,omitempty"`
	Blueprint    domain.ForumBlueprint `json:"blueprint,omitempty"`
}

func (h *apiHandler) handleCreateSession(w http.ResponseWriter, r *http.Request) {
	o := h.orch(w)
	if o == nil {
		return
	}
	var req createSessionRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	input := app.CreateSessionInput{
		Topic:        strings.TrimSpace(req.Topic),
		ControlMode:  req.ControlMode,
		VenueTheme:   req.VenueTheme,
		Participants: req.Participants,
		Blueprint:    req.Blueprint,
	}

	if req.PresetID != "" {
		for _, p := range h.opts.Presets {
			if p.ID == req.PresetID {
				if input.Topic == "" {
					input.Topic = p.Topic
				}
				if input.VenueTheme == "" {
					input.VenueTheme = p.VenueTheme
				}
				if len(input.Participants) == 0 {
					input.Participants = p.Participants
				}
				frame := p.DefaultFrame
				input.InitialFrame = &frame
				input.SeedQaItems = p.SeedQaItems
				break
			}
		}
	}

	if input.Topic == "" {
		writeError(w, http.StatusBadRequest, "topic is required")
		return
	}
	if len(input.Participants) == 0 && h.opts.BuildLineup != nil {
		input.Participants = h.opts.BuildLineup(input.Topic)
	}

	snap, err := o.CreateSession(r.Context(), input)
	if err != nil {
		writeStatusError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, snap)
}

func (h *apiHandler) handleGetSnapshot(w http.ResponseWriter, r *http.Request) {
	o := h.orch(w)
	if o == nil {
		return
	}
	snap, err := o.GetSnapshot(r.Context(), r.PathValue("id"))
	if err != nil {
		writeStatusError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, snap)
}

func (h *apiHandler) handleStartSession(w http.ResponseWriter, r *http.Request) {
	o := h.orch(w)
	if o == nil {
		return
	}
	snap, err := o.StartSession(r.Context(), r.PathValue("id"))
	if err != nil {
		writeStatusError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, snap)
}

func (h *apiHandler) handleStepNext(w http.ResponseWriter, r *http.Request) {
	o := h.orch(w)
	if o == nil {
		return
	}
	snap, err := o.StepNext(r.Context(), r.PathValue("id"))
	if err != nil {
		writeStatusError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, snap)
}

type setModeRequest struct {
	ControlMode domain.ControlMode `json:"control_mode"`
}

func (h *apiHandler) handleSetMode(w http.ResponseWriter, r *http.Request) {
	o := h.orch(w)
	if o == nil {
		return
	}
	var req setModeRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	snap, err := o.SetControlMode(r.Context(), r.PathValue("id"), req.ControlMode)
	if err != nil {
		writeStatusError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, snap)
}

func (h *apiHandler) handleIntervene(w http.ResponseWriter, r *http.Request) {
	o := h.orch(w)
	if o == nil {
		return
	}
	var iv domain.Intervention
	if err := decodeJSON(r, &iv); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	sessionID := r.PathValue("id")
	if iv.ID == "" {
		iv.ID = "iv-" + uuid.NewString()
	}
	if iv.SessionID == "" {
		iv.SessionID = sessionID
	}
	if iv.SchemaVersion == "" {
		iv.SchemaVersion = domain.SchemaVersion
	}
	if iv.Timestamp.IsZero() {
		iv.Timestamp = time.Now().UTC()
	}
	snap, err := o.ApplyIntervention(r.Context(), sessionID, iv)
	if err != nil {
		writeStatusError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, snap)
}

type submitQaRequest struct {
	IssueID string              `json:"issue_id,omitempty"`
	Kind    domain.QuestionKind `json:"kind"`
	Prompt  string              `json:"prompt"`
}

func (h *apiHandler) handleSubmitQa(w http.ResponseWriter, r *http.Request) {
	o := h.orch(w)
	if o == nil {
		return
	}
	var req submitQaRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if strings.TrimSpace(req.Prompt) == "" {
		writeError(w, http.StatusBadRequest, "prompt is required")
		return
	}
	sessionID := r.PathValue("id")
	item := domain.QaBoardItem{
		ID:            "qa-" + uuid.NewString(),
		SessionID:     sessionID,
		SchemaVersion: domain.SchemaVersion,
		IssueID:       req.IssueID,
		Kind:          req.Kind,
		Prompt:        strings.TrimSpace(req.Prompt),
		Status:        domain.QaStatusOpen,
		CreatedAt:     time.Now().UTC().Format(time.RFC3339),
	}
	created, err := o.SubmitQaItem(r.Context(), sessionID, item)
	if err != nil {
		writeStatusError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, created)
}

type addQaContributionRequest struct {
	AuthorID string                  `json:"author_id,omitempty"`
	Kind     domain.ContributionKind `json:"kind"`
	Body     string                  `json:"body"`
}

func (h *apiHandler) handleAddQaContribution(w http.ResponseWriter, r *http.Request) {
	o := h.orch(w)
	if o == nil {
		return
	}
	var req addQaContributionRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if strings.TrimSpace(req.Body) == "" {
		writeError(w, http.StatusBadRequest, "body is required")
		return
	}
	authorID := strings.TrimSpace(req.AuthorID)
	if authorID == "" {
		authorID = "audience"
	}
	contrib := domain.AudienceContribution{
		ID:        "qac-" + uuid.NewString(),
		AuthorID:  authorID,
		Kind:      req.Kind,
		Body:      strings.TrimSpace(req.Body),
		CreatedAt: time.Now().UTC().Format(time.RFC3339),
	}
	if err := o.AddQaContribution(r.Context(), r.PathValue("id"), r.PathValue("qaId"), contrib); err != nil {
		writeStatusError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, contrib)
}

type upvoteQaRequest struct {
	VoterID string `json:"voter_id,omitempty"`
	Delta   int    `json:"delta"`
}

func (h *apiHandler) handleUpvoteQa(w http.ResponseWriter, r *http.Request) {
	o := h.orch(w)
	if o == nil {
		return
	}
	var req upvoteQaRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if req.Delta == 0 {
		req.Delta = 1
	}
	voterID := strings.TrimSpace(req.VoterID)
	if voterID == "" {
		voterID = "audience"
	}
	score, err := o.UpvoteQaItem(r.Context(), r.PathValue("id"), r.PathValue("qaId"), voterID, req.Delta)
	if err != nil {
		writeStatusError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"score": score})
}

type mergeQaRequest struct {
	SourceQaID string `json:"source_qa_id"`
}

func (h *apiHandler) handleMergeQa(w http.ResponseWriter, r *http.Request) {
	o := h.orch(w)
	if o == nil {
		return
	}
	var req mergeQaRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if strings.TrimSpace(req.SourceQaID) == "" {
		writeError(w, http.StatusBadRequest, "source_qa_id is required")
		return
	}
	item, err := o.MergeQaItems(r.Context(), r.PathValue("id"), r.PathValue("qaId"), req.SourceQaID)
	if err != nil {
		writeStatusError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, item)
}

func (h *apiHandler) handleDeferQa(w http.ResponseWriter, r *http.Request) {
	o := h.orch(w)
	if o == nil {
		return
	}
	item, err := o.DeferQaItem(r.Context(), r.PathValue("id"), r.PathValue("qaId"))
	if err != nil {
		writeStatusError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, item)
}

type answerQaRequest struct {
	SpeakerID               string   `json:"speaker_id,omitempty"`
	ConventionAudit         string   `json:"convention_audit,omitempty"`
	TradeoffAnalysis        string   `json:"tradeoff_analysis,omitempty"`
	ElevatedSynthesis       string   `json:"elevated_synthesis,omitempty"`
	ReferencedContributions []string `json:"referenced_contributions,omitempty"`
}

func (h *apiHandler) handleAnswerQa(w http.ResponseWriter, r *http.Request) {
	o := h.orch(w)
	if o == nil {
		return
	}
	var req answerQaRequest
	if r.Body != nil && r.ContentLength != 0 {
		if err := decodeJSON(r, &req); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
	}
	ans := domain.HigherOrderAnswer{
		SpeakerID:               req.SpeakerID,
		ConventionAudit:         req.ConventionAudit,
		TradeoffAnalysis:        req.TradeoffAnalysis,
		ElevatedSynthesis:       req.ElevatedSynthesis,
		ReferencedContributions: req.ReferencedContributions,
		AnsweredAt:              time.Now().UTC().Format(time.RFC3339),
	}
	item, err := o.AnswerQaItem(r.Context(), r.PathValue("id"), r.PathValue("qaId"), ans)
	if err != nil {
		writeStatusError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, item)
}

func (h *apiHandler) handleProceedings(w http.ResponseWriter, r *http.Request) {
	o := h.orch(w)
	if o == nil {
		return
	}
	sessionID := r.PathValue("id")
	md, err := o.GetProceedingsMarkdown(r.Context(), sessionID)
	if err != nil {
		writeStatusError(w, err)
		return
	}
	if r.URL.Query().Get("format") == "markdown" {
		w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = io.WriteString(w, md)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"session_id": sessionID,
		"markdown":   md,
	})
}

type spinOffRequest struct {
	Topic string `json:"topic,omitempty"`
}

func (h *apiHandler) handleSpinOff(w http.ResponseWriter, r *http.Request) {
	o := h.orch(w)
	if o == nil {
		return
	}
	var req spinOffRequest
	if r.Body != nil && r.ContentLength != 0 {
		if err := decodeJSON(r, &req); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
	}
	snap, err := o.CreateSpinOff(r.Context(), r.PathValue("id"), strings.TrimSpace(req.Topic))
	if err != nil {
		writeStatusError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, snap)
}

func (h *apiHandler) handleWS(w http.ResponseWriter, r *http.Request) {
	if h.opts.Hub == nil {
		writeError(w, http.StatusServiceUnavailable, "websocket hub not configured")
		return
	}
	o := h.orch(w)
	if o == nil {
		return
	}
	sessionID := r.PathValue("id")
	h.opts.Hub.ServeWS(w, r, sessionID, func(ctx context.Context) (domain.SessionSnapshot, error) {
		return o.GetSnapshot(ctx, sessionID)
	})
}

func decodeJSON(r *http.Request, dst any) error {
	if r.Body == nil {
		return errors.New("request body is required")
	}
	dec := json.NewDecoder(r.Body)
	return dec.Decode(dst)
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func writeStatusError(w http.ResponseWriter, err error) {
	msg := err.Error()
	lower := strings.ToLower(msg)
	switch {
	case strings.Contains(lower, "not found"):
		writeError(w, http.StatusNotFound, msg)
	case strings.Contains(lower, "invalid"), strings.Contains(lower, "required"):
		writeError(w, http.StatusBadRequest, msg)
	default:
		writeError(w, http.StatusInternalServerError, msg)
	}
}

func spaHandler(staticFS fs.FS) http.Handler {
	fileServer := http.FileServer(http.FS(staticFS))

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cleanPath := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
		if cleanPath == "." {
			cleanPath = ""
		}

		if cleanPath != "" {
			if info, err := fs.Stat(staticFS, cleanPath); err == nil && !info.IsDir() {
				fileServer.ServeHTTP(w, r)
				return
			}
			// Do not silently rewrite missing asset requests (e.g. .js/.css) to HTML.
			if strings.Contains(path.Base(cleanPath), ".") {
				http.NotFound(w, r)
				return
			}
		}

		f, err := staticFS.Open("index.html")
		if err != nil {
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = w.Write([]byte("web bundle not built yet: run `mise run build:web` or `mise run dev:web`\n"))
			return
		}
		defer f.Close()

		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		_, _ = io.Copy(w, f)
	})
}
