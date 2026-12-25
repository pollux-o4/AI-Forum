package httpadapter

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"log"
	"net/http"
	"net/url"
	"strings"

	"ai-forum/internal/app"
)

const (
	signInCookie    = "aiforum_signin"
	signInCookieAge = 10 * 60
	signInPath      = "/api/auth"
)

type signInState struct {
	Verifier string `json:"v"`
	Back     string `json:"b"`
}

func (h *apiHandler) registerSignInRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/auth/start", h.handleSignInStart)
	mux.HandleFunc("GET /api/auth/callback", h.handleSignInCallback)
	mux.HandleFunc("POST /api/account/sign-out", h.handleSignOut)
}

func (h *apiHandler) handleSignInStart(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		writeStatusError(w, err)
		return
	}
	verifier := base64.RawURLEncoding.EncodeToString(raw)
	sum := sha256.Sum256([]byte(verifier))
	challenge := base64.RawURLEncoding.EncodeToString(sum[:])

	back := safeBack(r.URL.Query().Get("back"))
	callback := publicURL(r) + "/api/auth/callback"
	startURL, err := h.opts.Identity.StartURL(r.URL.Query().Get("method"), callback, challenge)
	if err != nil {
		writeCoded(w, http.StatusBadRequest, "invalid_method", "지원하지 않는 로그인 방법이에요.")
		return
	}

	state, err := json.Marshal(signInState{Verifier: verifier, Back: back})
	if err != nil {
		writeStatusError(w, err)
		return
	}
	http.SetCookie(w, &http.Cookie{
		Name:     signInCookie,
		Value:    base64.RawURLEncoding.EncodeToString(state),
		Path:     signInPath,
		MaxAge:   signInCookieAge,
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
		Secure:   isHTTPS(r),
	})
	http.Redirect(w, r, startURL, http.StatusFound)
}

func (h *apiHandler) handleSignInCallback(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	clearSignInCookie(w, r)

	state, ok := readSignInCookie(r)
	back := safeBack(state.Back)
	code := r.URL.Query().Get("code")
	account, hasAccount := accountFrom(r.Context())
	if !ok || code == "" || !hasAccount {
		http.Redirect(w, r, withKept(back, "0"), http.StatusSeeOther)
		return
	}

	if h.limits.writes.Allow(app.VisitorKey(r.RemoteAddr)) != nil {
		http.Redirect(w, r, withKept(back, "0"), http.StatusSeeOther)
		return
	}
	id, err := h.opts.Identity.Exchange(r.Context(), code, state.Verifier)
	if err != nil {
		log.Printf("sign in: %v", err)
		http.Redirect(w, r, withKept(back, "0"), http.StatusSeeOther)
		return
	}

	_, key, err := h.opts.Accounts.SignIn(r.Context(), account, id)
	if err != nil {
		log.Printf("sign in: %v", err)
		http.Redirect(w, r, withKept(back, "0"), http.StatusSeeOther)
		return
	}
	setAccountCookie(w, r, key)
	http.Redirect(w, r, withKept(back, "1"), http.StatusSeeOther)
}

func (h *apiHandler) handleSignOut(w http.ResponseWriter, r *http.Request) {
	account, ok := signedInAccount(w, r)
	if !ok {
		return
	}
	if err := h.opts.Accounts.CanSignOut(account); err != nil {
		writeCoded(w, http.StatusConflict, "not_kept", err.Error())
		return
	}
	http.SetCookie(w, &http.Cookie{
		Name:     accountCookie,
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
		Secure:   isHTTPS(r),
	})
	w.WriteHeader(http.StatusNoContent)
}

func readSignInCookie(r *http.Request) (signInState, bool) {
	c, err := r.Cookie(signInCookie)
	if err != nil || c.Value == "" {
		return signInState{}, false
	}
	raw, err := base64.RawURLEncoding.DecodeString(c.Value)
	if err != nil {
		return signInState{}, false
	}
	var state signInState
	if err := json.Unmarshal(raw, &state); err != nil || state.Verifier == "" {
		return signInState{}, false
	}
	return state, true
}

func clearSignInCookie(w http.ResponseWriter, r *http.Request) {
	http.SetCookie(w, &http.Cookie{
		Name:     signInCookie,
		Value:    "",
		Path:     signInPath,
		MaxAge:   -1,
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
		Secure:   isHTTPS(r),
	})
}

func isHTTPS(r *http.Request) bool {
	return r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https")
}

func publicURL(r *http.Request) string {
	scheme := "http"
	if isHTTPS(r) {
		scheme = "https"
	}
	return scheme + "://" + r.Host
}

func safeBack(raw string) string {
	// Browsers drop tabs and newlines and read a backslash as a slash, so "/\t/evil" leaves the site.
	u, err := url.Parse(raw)
	if err != nil || u.Host != "" || !strings.HasPrefix(raw, "/") || strings.HasPrefix(raw, "//") || strings.Contains(raw, `\`) {
		return "/"
	}
	return raw
}

func withKept(back, value string) string {
	u, err := url.Parse(back)
	if err != nil {
		return "/?kept=" + value
	}
	q := u.Query()
	q.Set("kept", value)
	u.RawQuery = q.Encode()
	return u.String()
}
