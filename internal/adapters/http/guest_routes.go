package httpadapter

import (
	"context"
	"net/http"
	"time"

	"ai-forum/internal/domain"
)

// Inviter is the guest-seat use case (FORUM-005): invitations and the seats guests took.
type Inviter interface {
	Invite(ctx context.Context, sessionID string) (code string, expires time.Time, err error)
	Seats(ctx context.Context, sessionID string) ([]domain.Seat, error)
}

func (h *apiHandler) registerGuestRoutes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/sessions/{id}/invite", h.owned(h.handleInvite))
	// Guest names are shared with the owner only; the key hash never leaves the server.
	mux.HandleFunc("GET /api/sessions/{id}/guests", h.owned(h.handleGuests))
}

func (h *apiHandler) handleInvite(w http.ResponseWriter, r *http.Request) {
	code, expires, err := h.opts.Guests.Invite(r.Context(), r.PathValue("id"))
	if err != nil {
		writeStatusError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"code": code, "expires_at": expires})
}

type guestView struct {
	ParticipantID string `json:"participant_id"`
	GuestName     string `json:"guest_name"`
}

func (h *apiHandler) handleGuests(w http.ResponseWriter, r *http.Request) {
	seats, err := h.opts.Guests.Seats(r.Context(), r.PathValue("id"))
	if err != nil {
		writeStatusError(w, err)
		return
	}
	views := make([]guestView, 0, len(seats))
	for _, s := range seats {
		views = append(views, guestView{ParticipantID: s.ParticipantID, GuestName: s.GuestName})
	}
	writeJSON(w, http.StatusOK, views)
}
