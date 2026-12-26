package httpadapter

import (
	"net/http"

	"ai-forum/internal/domain"
)

// registerCompanionRoutes manages the owner's own AIs (FORUM-015).
func (h *apiHandler) registerCompanionRoutes(mux *http.ServeMux) {
	rooms := h.opts.Rooms
	type companion struct {
		Name string `json:"name"`
		App  string `json:"app"`
	}
	mux.HandleFunc("GET /api/ais", asOwner(func(r *http.Request, owner string, _ struct{}) (any, error) {
		list, err := rooms.Companions(r.Context(), owner)
		return map[string]any{"ais": append([]domain.Companion{}, list...)}, err
	}))
	mux.HandleFunc("POST /api/ais", asOwner(func(r *http.Request, owner string, req companion) (any, error) {
		return rooms.Connect(r.Context(), owner, req.Name, req.App)
	}))
	mux.HandleFunc("POST /api/ais/{id}/key", asOwner(func(r *http.Request, owner string, _ struct{}) (any, error) {
		return rooms.RenewKey(r.Context(), owner, r.PathValue("id"))
	}))
	mux.HandleFunc("DELETE /api/ais/{id}", func(w http.ResponseWriter, r *http.Request) {
		if account, ok := signedInAccount(w, r); ok {
			writeDone(w, rooms.Disconnect(r.Context(), account.ID, r.PathValue("id")))
		}
	})
}

// registerAIRoutes are the only paths an AI uses. Whoever has the key in them is that AI and nothing more.
func (h *apiHandler) registerAIRoutes(mux *http.ServeMux) {
	if h.opts.RoomMCP != nil {
		mux.Handle("/mcp/ai/{key}", h.opts.RoomMCP)
	}
	if h.opts.Rooms != nil {
		h.registerSeatRoutes(mux)
	}
}

// NewAIHandler serves the AIs and nothing else, for a listener the Internet may reach. The owner's
// screens and API do not exist there, so no header a caller invents can open them (ADR-0032).
func NewAIHandler(opts HandlerOptions) http.Handler {
	mux := http.NewServeMux()
	(&apiHandler{opts: opts, limits: newVisitorLimits()}).registerAIRoutes(mux)
	return mux
}
