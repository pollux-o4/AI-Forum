package httpadapter

import (
	"net/http"

	"ai-forum/internal/domain"
)

type starterDTO struct {
	ID    string            `json:"id"`
	Title string            `json:"title"`
	Topic string            `json:"topic"`
	Venue domain.VenueTheme `json:"venue"`
}

type homeResponse struct {
	Account  *accountView   `json:"account"`
	Starters []starterDTO   `json:"starters"`
	Spaces   []domain.Space `json:"spaces"`
}

func (h *apiHandler) registerHomeRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/home", h.handleHome)
}

func (h *apiHandler) handleHome(w http.ResponseWriter, r *http.Request) {
	account, ownerID, ok := h.firstAccount(w, r)
	if !ok {
		return
	}
	spaces, err := h.opts.Lobby.Spaces(r.Context(), ownerID)
	if err != nil {
		writeStatusError(w, err)
		return
	}
	starters := make([]starterDTO, 0, len(h.opts.Presets))
	for _, p := range h.opts.Presets {
		starters = append(starters, starterDTO{
			ID:    p.ID,
			Title: p.Title,
			Topic: p.Topic,
			Venue: p.VenueTheme,
		})
	}

	writeJSON(w, http.StatusOK, homeResponse{
		Account:  account,
		Starters: starters,
		Spaces:   spaces,
	})
}
