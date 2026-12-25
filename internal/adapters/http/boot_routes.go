package httpadapter

import (
	"errors"
	"net/http"

	"ai-forum/internal/domain"
)

type bootResponse struct {
	Account  *accountView            `json:"account"`
	Sessions []domain.Space          `json:"sessions"`
	Snapshot *domain.SessionSnapshot `json:"snapshot"`
}

// handleBoot는 첫 화면에 필요한 응답을 한 번에 묶어 왕복을 줄인다.
func (h *apiHandler) handleBoot(w http.ResponseWriter, r *http.Request) {
	o := h.orch(w)
	if o == nil {
		return
	}
	account, ownerID, ok := h.firstAccount(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	sessions, err := o.Spaces(ctx, ownerID)
	if err != nil {
		writeStatusError(w, err)
		return
	}

	sessionID := r.URL.Query().Get("session")
	if sessionID == "" && len(sessions) > 0 {
		sessionID = sessions[0].ID
	}

	var snapshot *domain.SessionSnapshot
	if sessionID != "" {
		snap, err := o.GetSnapshot(ctx, sessionID)
		if err != nil && !errors.Is(err, domain.ErrNotFound) {
			writeStatusError(w, err)
			return
		}
		if err == nil {
			snapshot = &snap
		}
	}

	writeJSON(w, http.StatusOK, bootResponse{
		Account:  account,
		Sessions: sessions,
		Snapshot: snapshot,
	})
}
