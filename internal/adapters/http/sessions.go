package httpadapter

import (
	"context"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

func (h *apiHandler) presetList() []PresetDTO {
	if h.opts.Presets == nil {
		return []PresetDTO{}
	}
	return h.opts.Presets
}

func (h *apiHandler) handleListPresets(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, h.presetList())
}

func (h *apiHandler) listSessions(ctx context.Context, o *app.Orchestrator) ([]domain.ForumSession, error) {
	owner := ""
	if account, ok := accountFrom(ctx); ok {
		owner = account.ID
	}
	sessions, err := o.ListSessions(ctx, owner)
	if err != nil {
		return nil, err
	}
	if sessions == nil {
		return []domain.ForumSession{}, nil
	}
	return sessions, nil
}

func (h *apiHandler) handleListSessions(w http.ResponseWriter, r *http.Request) {
	o := h.orch(w)
	if o == nil {
		return
	}
	sessions, err := h.listSessions(r.Context(), o)
	if err != nil {
		writeStatusError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, sessions)
}

// engineHostedRequest is the only engine value a client may ask for; the plan decides the model.
const engineHostedRequest = "hosted"

type createSessionRequest struct {
	PresetID     string                `json:"preset_id,omitempty"`
	Topic        string                `json:"topic"`
	ControlMode  domain.ControlMode    `json:"control_mode,omitempty"`
	VenueTheme   domain.VenueTheme     `json:"venue_theme,omitempty"`
	Participants []domain.Participant  `json:"participants,omitempty"`
	Blueprint    domain.ForumBlueprint `json:"blueprint,omitempty"`
	// Engine "hosted" asks for the plan's model; anything else is the free demo script.
	Engine string `json:"engine,omitempty"`
}

func (h *apiHandler) handleCreateSession(w http.ResponseWriter, r *http.Request) {
	callJSON(h, w, r, http.StatusCreated, false, func(ctx context.Context, o *app.Orchestrator, r *http.Request, req createSessionRequest) (any, error) {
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
			return nil, badRequestError{"topic is required"}
		}
		if account, ok := accountFrom(r.Context()); ok {
			input.OwnerID = account.ID
			if h.opts.HostedReady && req.Engine == engineHostedRequest {
				plan, _ := domain.PlanByID(account.Plan)
				input.Engine = plan.Engine
			}
		}
		if len(input.Participants) == 0 && h.opts.BuildLineup != nil {
			input.Participants = h.opts.BuildLineup(input.Topic)
		}
		return o.CreateSession(ctx, input)
	})
}

func (h *apiHandler) handleGetSnapshot(w http.ResponseWriter, r *http.Request) {
	callJSON(h, w, r, http.StatusOK, true, func(ctx context.Context, o *app.Orchestrator, r *http.Request, _ struct{}) (any, error) {
		return o.GetSnapshot(ctx, r.PathValue("id"))
	})
}

func (h *apiHandler) handleStartSession(w http.ResponseWriter, r *http.Request) {
	callJSON(h, w, r, http.StatusOK, true, func(ctx context.Context, o *app.Orchestrator, r *http.Request, _ struct{}) (any, error) {
		return o.StartSession(ctx, r.PathValue("id"))
	})
}

func (h *apiHandler) handleStepNext(w http.ResponseWriter, r *http.Request) {
	callJSON(h, w, r, http.StatusOK, true, func(ctx context.Context, o *app.Orchestrator, r *http.Request, _ struct{}) (any, error) {
		return o.StepNext(ctx, r.PathValue("id"))
	})
}

type setModeRequest struct {
	ControlMode domain.ControlMode `json:"control_mode"`
}

func (h *apiHandler) handleSetMode(w http.ResponseWriter, r *http.Request) {
	callJSON(h, w, r, http.StatusOK, false, func(ctx context.Context, o *app.Orchestrator, r *http.Request, req setModeRequest) (any, error) {
		return o.SetControlMode(ctx, r.PathValue("id"), req.ControlMode)
	})
}

func (h *apiHandler) handleIntervene(w http.ResponseWriter, r *http.Request) {
	callJSON(h, w, r, http.StatusOK, false, func(ctx context.Context, o *app.Orchestrator, r *http.Request, iv domain.Intervention) (any, error) {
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
		return o.ApplyIntervention(ctx, sessionID, iv)
	})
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
	writeJSON(w, http.StatusOK, map[string]any{"session_id": sessionID, "markdown": md})
}

type spinOffRequest struct {
	Topic string `json:"topic,omitempty"`
}

func (h *apiHandler) handleSpinOff(w http.ResponseWriter, r *http.Request) {
	callJSON(h, w, r, http.StatusCreated, true, func(ctx context.Context, o *app.Orchestrator, r *http.Request, req spinOffRequest) (any, error) {
		return o.CreateSpinOff(ctx, r.PathValue("id"), strings.TrimSpace(req.Topic))
	})
}
