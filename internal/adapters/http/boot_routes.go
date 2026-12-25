package httpadapter

import (
	"errors"
	"net/http"

	"ai-forum/internal/domain"
)

type bootResponse struct {
	Account  *accountView            `json:"account"`
	Presets  []PresetDTO             `json:"presets"`
	Sessions []domain.ForumSession   `json:"sessions"`
	Snapshot *domain.SessionSnapshot `json:"snapshot"`
}

// handleBoot는 첫 화면에 필요한 네 응답을 한 번에 묶어 왕복을 줄인다.
func (h *apiHandler) handleBoot(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	o := h.orch(w)
	if o == nil {
		return
	}
	ctx := r.Context()

	var account *accountView
	if h.opts.Accounts != nil {
		acc, ok := signedInAccount(w, r)
		if !ok {
			return
		}
		view, err := h.accountView(ctx, acc)
		if err != nil {
			writeStatusError(w, err)
			return
		}
		account = &view
	}

	sessions, err := h.listSessions(ctx, o)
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
		Presets:  h.presetList(),
		Sessions: sessions,
		Snapshot: snapshot,
	})
}
