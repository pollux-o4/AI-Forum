package httpadapter

import (
	"context"
	"net"
	"net/http"
	"slices"
	"strings"

	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

// PCAIs are the AI programs of the server's own PC.
type PCAIs interface {
	Apps() []app.LocalApp
	Check(ctx context.Context) // asks each program once, to know whether it answers
}

// Personal is what makes a server the owner's own: everyone who reaches it is the owner (ADR-0028).
type Personal struct {
	Owner domain.Account
	AIs   PCAIs
	Hosts []string // names besides this PC's own, as the browser sends them
}

func (p *Personal) apps() []app.LocalApp {
	if p == nil {
		return nil
	}
	return append([]app.LocalApp{}, p.AIs.Apps()...)
}

func (h *apiHandler) registerPersonalRoutes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/pc/check", asOwner(func(r *http.Request, _ string, _ struct{}) (any, error) {
		h.opts.Personal.AIs.Check(r.Context())
		return map[string]any{"pc": h.opts.Personal.apps()}, nil
	}))
	mux.HandleFunc("POST /api/rooms/begin", asOwner(func(r *http.Request, owner string, req struct {
		Question string   `json:"question"`
		AIs      []string `json:"ais"`
		To       string   `json:"to"`
	}) (any, error) {
		return h.opts.Rooms.Begin(r.Context(), owner, req.Question, req.To, req.AIs...)
	}))
}

// onlyKnownHosts refuses names that merely point here. Without a login, a web page whose name was
// turned to this PC could otherwise read everything (DNS rebinding).
func (h *apiHandler) onlyKnownHosts(next http.Handler) http.Handler {
	own := h.opts.Personal
	if own == nil {
		return next
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !isThisPC(r.Host) && !slices.ContainsFunc(own.Hosts, func(name string) bool { return strings.EqualFold(name, r.Host) }) {
			writeCoded(w, http.StatusMisdirectedRequest, "unknown_host", "허용하지 않은 주소예요. 서버의 -allow-host에 이 주소를 추가해 주세요.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

func isThisPC(hostport string) bool {
	host, _, err := net.SplitHostPort(hostport)
	if err != nil {
		host = hostport
	}
	host = strings.Trim(host, "[]")
	ip := net.ParseIP(host)
	return strings.EqualFold(host, "localhost") || ip != nil && ip.IsLoopback()
}
