package httpadapter

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"

	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

// maxBillingBytes bounds a provider webhook; real events are a few kilobytes.
const maxBillingBytes = 256 << 10

type accountCosts struct {
	Quick int `json:"quick"`
	Forum int `json:"forum"`
}

type accountView struct {
	Allowance domain.Allowance `json:"allowance"`
	Plans     []domain.Plan    `json:"plans"`
	CanBuy    bool             `json:"can_buy"`
	Hosted    bool             `json:"hosted"`
	Costs     accountCosts     `json:"costs"`
	Kept      bool             `json:"kept"`
	Email     string           `json:"email"`
	SignIn    []string         `json:"sign_in"`
	// PC lists the AIs of this PC; null when the server is not a personal one.
	PC []app.LocalApp `json:"pc"`
	// AIs are the owner's own, each connected once.
	AIs []domain.Companion `json:"ais"`
	// AIOrigin is the address to give them; empty means the one this screen came from.
	AIOrigin string `json:"ai_origin,omitempty"`
}

func (h *apiHandler) registerAccountRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/account", h.handleGetAccount)
	if h.opts.Removal != nil {
		mux.HandleFunc("DELETE /api/account", h.handleDeleteAccount)
	}
	mux.HandleFunc("POST /api/account/keys", h.handleNewKey)
	mux.HandleFunc("POST /api/account/restore", h.handleRestore)
	mux.HandleFunc("POST /api/account/checkout", h.handleCheckout)
	mux.HandleFunc("POST /api/account/portal", h.handlePortal)
	mux.HandleFunc("POST /api/billing/events", h.handleBillingEvent)
}

func (h *apiHandler) accountView(ctx context.Context, account domain.Account) (accountView, error) {
	allowance, err := h.opts.Accounts.Allowance(ctx, account)
	if err != nil {
		return accountView{}, err
	}
	ais := []domain.Companion{}
	if h.opts.Rooms != nil {
		known, err := h.opts.Rooms.Companions(ctx, account.ID)
		if err != nil {
			return accountView{}, err
		}
		ais = append(ais, known...)
	}
	signIn := []string{}
	if h.opts.Identity != nil {
		signIn = h.opts.Identity.Methods()
	}
	return accountView{
		Allowance: allowance,
		Plans:     domain.Plans(),
		CanBuy:    h.opts.Accounts.CanBuy(),
		Hosted:    h.opts.HostedReady,
		Costs:     accountCosts{Quick: domain.QuickAnalysisCredits, Forum: domain.ForumCredits},
		Kept:      account.Kept,
		Email:     account.Email,
		SignIn:    signIn,
		PC:        h.opts.Personal.apps(),
		AIs:       ais,
		AIOrigin:  h.opts.AIOrigin,
	}, nil
}

func (h *apiHandler) writeAccount(w http.ResponseWriter, r *http.Request, account domain.Account) {
	view, err := h.accountView(r.Context(), account)
	if err != nil {
		writeStatusError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, view)
}

func (h *apiHandler) handleGetAccount(w http.ResponseWriter, r *http.Request) {
	account, ok := signedInAccount(w, r)
	if !ok {
		return
	}
	h.writeAccount(w, r, account)
}

// handleDeleteAccount also clears the cookie, so the next visit starts as a new person.
func (h *apiHandler) handleDeleteAccount(w http.ResponseWriter, r *http.Request) {
	account, ok := signedInAccount(w, r)
	if !ok {
		return
	}
	if err := h.opts.Removal.Remove(r.Context(), account); err != nil {
		writeStatusError(w, err)
		return
	}
	clearAccountCookie(w, r)
	w.WriteHeader(http.StatusNoContent)
}

func (h *apiHandler) handleNewKey(w http.ResponseWriter, r *http.Request) {
	account, ok := signedInAccount(w, r)
	if !ok {
		return
	}
	key, err := h.opts.Accounts.NewKey(r.Context(), account.ID)
	if err != nil {
		writeStatusError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"key": key})
}

type restoreRequest struct {
	Key string `json:"key"`
}

// handleRestore puts a key from another device into this browser's cookie.
func (h *apiHandler) handleRestore(w http.ResponseWriter, r *http.Request) {
	var req restoreRequest
	if !decodeBody(w, r, &req) {
		return
	}
	key := strings.TrimSpace(req.Key)
	account, err := h.opts.Accounts.Find(r.Context(), key)
	if err != nil {
		writeStatusError(w, err)
		return
	}
	setAccountCookie(w, r, key)
	h.writeAccount(w, r, account)
}

type planRequest struct {
	Plan string `json:"plan"`
}

func (h *apiHandler) handleCheckout(w http.ResponseWriter, r *http.Request) {
	account, ok := signedInAccount(w, r)
	if !ok {
		return
	}
	var req planRequest
	if !decodeBody(w, r, &req) {
		return
	}
	url, err := h.opts.Accounts.CheckoutURL(r.Context(), account, domain.PlanID(req.Plan))
	if err != nil {
		writeStatusError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"url": url})
}

func (h *apiHandler) handlePortal(w http.ResponseWriter, r *http.Request) {
	account, ok := signedInAccount(w, r)
	if !ok {
		return
	}
	url, err := h.opts.Accounts.PortalURL(r.Context(), account)
	if err != nil {
		writeStatusError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"url": url})
}

// handleBillingEvent is called by the payment provider, which signs the body instead of sending a key.
func (h *apiHandler) handleBillingEvent(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBillingBytes))
	if err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			writeCoded(w, http.StatusRequestEntityTooLarge, "too_large", "요청이 너무 커요.")
			return
		}
		writeCoded(w, http.StatusBadRequest, "invalid_request", "요청 내용을 확인하지 못했어요.")
		return
	}
	if err := h.opts.Accounts.ApplyEvent(r.Context(), r.Header, body); err != nil {
		writeStatusError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
