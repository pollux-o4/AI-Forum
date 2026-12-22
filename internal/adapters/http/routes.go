package httpadapter

import (
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"net/http"
	"strings"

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
	h := &apiHandler{svc: svc, opts: opts}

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

	mcpHandler := opts.MCPHandler
	if mcpHandler == nil {
		mcpHandler = http.NotFoundHandler()
	}
	mux.Handle("/mcp", mcpHandler)
	mux.Handle("/mcp/", mcpHandler)

	mux.Handle("/api/", http.NotFoundHandler())
	mux.Handle("/ws/", http.NotFoundHandler())
	mux.Handle("/", spaHandler(staticFS))
	return mux
}

type apiHandler struct {
	svc  *app.Service
	opts HandlerOptions
}

type badRequestError struct{ msg string }

func (e badRequestError) Error() string { return e.msg }

func (h *apiHandler) orch(w http.ResponseWriter) *app.Orchestrator {
	o := h.svc.Orchestrator()
	if o == nil {
		writeError(w, http.StatusServiceUnavailable, "orchestrator not configured")
		return nil
	}
	return o
}

const maxBodyBytes = 1 << 20

// callJSON runs the shared orch -> optional/required JSON decode -> service call -> JSON response pipeline.
func callJSON[Req any](
	h *apiHandler,
	w http.ResponseWriter,
	r *http.Request,
	status int,
	optionalBody bool,
	fn func(ctx context.Context, o *app.Orchestrator, r *http.Request, req Req) (any, error),
) {
	o := h.orch(w)
	if o == nil {
		return
	}
	var req Req
	if !optionalBody || (r.Body != nil && r.ContentLength != 0) {
		if err := decodeJSON(w, r, &req); err != nil {
			var maxErr *http.MaxBytesError
			if errors.As(err, &maxErr) {
				writeError(w, http.StatusRequestEntityTooLarge, err.Error())
				return
			}
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
	}
	res, err := fn(r.Context(), o, r, req)
	if err != nil {
		var br badRequestError
		if errors.As(err, &br) {
			writeError(w, http.StatusBadRequest, br.msg)
			return
		}
		writeStatusError(w, err)
		return
	}
	writeJSON(w, status, res)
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

func decodeJSON(w http.ResponseWriter, r *http.Request, dst any) error {
	if r.Body == nil {
		return errors.New("request body is required")
	}
	return json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBodyBytes)).Decode(dst)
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
	case errors.Is(err, app.ErrQuestionClosed):
		writeError(w, http.StatusConflict, msg)
	case strings.Contains(lower, "not found"):
		writeError(w, http.StatusNotFound, msg)
	case strings.Contains(lower, "invalid"), strings.Contains(lower, "required"):
		writeError(w, http.StatusBadRequest, msg)
	default:
		writeError(w, http.StatusInternalServerError, msg)
	}
}
