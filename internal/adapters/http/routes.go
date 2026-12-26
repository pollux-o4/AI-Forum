package httpadapter

import (
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"net/http"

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
}

// HandlerOptions configures optional inbound adapters injected by the composition root.
type HandlerOptions struct {
	Hub         *Hub
	MCPHandler  http.Handler
	Presets     []PresetDTO
	BuildLineup func(topic string) []domain.Participant
	// Accounts turns on accounts and ownership. Nil keeps the open, unowned API.
	Accounts *app.Accounts
	Analyst  *app.Analyst
	Guests   Inviter
	Rooms    *app.Rooms
	Lobby    *app.Lobby
	// Removal opens DELETE /api/account (FORUM-011).
	Removal *app.AccountRemoval
	RoomMCP http.Handler // where the owner's AIs connect, at /mcp/ai/{key}
	// AIOrigin is where AIs in the cloud reach NewAIHandler. Empty: they use the address of the screen.
	AIOrigin string
	Identity domain.IdentityProvider // nil: no sign-in buttons
	// HostedReady says a model provider is configured, so "engine": "hosted" is honoured.
	HostedReady  bool
	RoomStarters []string
	// Personal turns the server into the owner's own (ADR-0028). Nil keeps accounts per browser.
	Personal *Personal
	// Trial marks every screen as the trial server (ADR-0031).
	Trial bool
}

// NewHandler wires inbound HTTP/API boundaries and SPA static fallback (ADR-0007, ADR-0008).
func NewHandler(svc *app.Service, staticFS fs.FS) http.Handler {
	return NewHandlerWithOptions(svc, staticFS, HandlerOptions{})
}

// NewHandlerWithOptions wires all REST API endpoints, WebSocket hub, MCP mount, and SPA fallback.
func NewHandlerWithOptions(svc *app.Service, staticFS fs.FS, opts HandlerOptions) http.Handler {
	mux := http.NewServeMux()
	h := &apiHandler{svc: svc, opts: opts, limits: newVisitorLimits()}

	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, svc.Health())
	})
	mux.HandleFunc("GET /api/boot", h.handleBoot)
	mux.HandleFunc("GET /api/sessions", h.handleListSessions)
	mux.HandleFunc("POST /api/sessions", h.handleCreateSession)
	mux.HandleFunc("GET /api/sessions/{id}/snapshot", h.handleGetSnapshot)
	mux.HandleFunc("DELETE /api/sessions/{id}", h.owned(h.handleDeleteSession))
	mux.HandleFunc("POST /api/sessions/{id}/start", h.owned(h.handleStartSession))
	mux.HandleFunc("POST /api/sessions/{id}/step", h.owned(h.handleStepNext))
	mux.HandleFunc("POST /api/sessions/{id}/mode", h.owned(h.handleSetMode))
	mux.HandleFunc("POST /api/sessions/{id}/intervene", h.owned(h.handleIntervene))
	mux.HandleFunc("POST /api/sessions/{id}/qa", h.owned(h.handleSubmitQa))
	mux.HandleFunc("POST /api/sessions/{id}/qa/{qaId}/contributions", h.owned(h.handleAddQaContribution))
	mux.HandleFunc("POST /api/sessions/{id}/qa/{qaId}/upvote", h.owned(h.handleUpvoteQa))
	mux.HandleFunc("POST /api/sessions/{id}/qa/{qaId}/merge", h.owned(h.handleMergeQa))
	mux.HandleFunc("POST /api/sessions/{id}/qa/{qaId}/defer", h.owned(h.handleDeferQa))
	mux.HandleFunc("POST /api/sessions/{id}/qa/{qaId}/answer", h.owned(h.handleAnswerQa))
	mux.HandleFunc("GET /api/sessions/{id}/proceedings", h.handleProceedings)
	mux.HandleFunc("POST /api/sessions/{id}/spinoff", h.owned(h.handleSpinOff))
	if opts.Accounts != nil {
		h.registerAccountRoutes(mux)
	}
	if opts.Analyst != nil {
		h.registerAnalysisRoutes(mux)
	}
	if opts.Guests != nil {
		h.registerGuestRoutes(mux)
	}

	if opts.Rooms != nil {
		h.registerRoomRoutes(mux)
	}
	if opts.Personal != nil {
		h.registerPersonalRoutes(mux)
	}
	if opts.Lobby != nil {
		h.registerHomeRoutes(mux)
	}
	h.registerAIRoutes(mux)
	if opts.Accounts != nil && opts.Identity != nil {
		h.registerSignInRoutes(mux)
	}

	mux.HandleFunc("GET /ws/sessions/{id}", h.handleWS)

	mcpHandler := opts.MCPHandler
	if mcpHandler == nil {
		mcpHandler = http.NotFoundHandler()
	}
	mux.Handle("/mcp", mcpHandler)
	mux.Handle("/mcp/", mcpHandler)

	mux.Handle("/api/", http.NotFoundHandler())
	mux.Handle("/ws/", http.NotFoundHandler())
	mux.Handle("/", spaHandler(staticFS, opts.Trial))
	return h.onlyKnownHosts(h.gate(mux))
}

type apiHandler struct {
	svc    *app.Service
	opts   HandlerOptions
	limits visitorLimits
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

const maxBodyBytes = 64 << 10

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
		if !decodeBody(w, r, &req) {
			return
		}
	}
	res, err := fn(r.Context(), o, r, req)
	if err != nil {
		var br badRequestError
		if errors.As(err, &br) {
			writeCoded(w, http.StatusBadRequest, "invalid_request", br.msg)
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

// decodeBody reads a JSON body and answers 400 or 413 itself when it cannot.
func decodeBody(w http.ResponseWriter, r *http.Request, dst any) bool {
	if err := decodeJSON(w, r, dst); err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			writeCoded(w, http.StatusRequestEntityTooLarge, "too_large", err.Error())
			return false
		}
		writeCoded(w, http.StatusBadRequest, "invalid_request", err.Error())
		return false
	}
	return true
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
