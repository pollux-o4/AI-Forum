package httpadapter

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"strings"

	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

const (
	accountCookie    = "aiforum_key"
	accountCookieAge = 365 * 24 * 60 * 60
	accountPath      = "/api/account"
	bootPath         = "/api/boot"
	homePath         = "/api/home"
	roomsBootPath    = "/api/rooms/boot"
	billingEventPath = "/api/billing/events"
)

var opensAccount = map[string]bool{
	accountPath:   true,
	bootPath:      true,
	homePath:      true,
	roomsBootPath: true,
}

type accountCtxKey struct{}

func withAccount(ctx context.Context, account domain.Account) context.Context {
	return context.WithValue(ctx, accountCtxKey{}, account)
}

func accountFrom(ctx context.Context) (domain.Account, bool) {
	account, ok := ctx.Value(accountCtxKey{}).(domain.Account)
	return account, ok
}

// signedInAccount returns the request's account or answers 401.
func signedInAccount(w http.ResponseWriter, r *http.Request) (domain.Account, bool) {
	account, ok := accountFrom(r.Context())
	if !ok {
		writeCoded(w, http.StatusUnauthorized, "no_account", "새로고침해 주세요.")
	}
	return account, ok
}

// firstAccount is the account part of every screen's first response. Without accounts it is empty.
func (h *apiHandler) firstAccount(w http.ResponseWriter, r *http.Request) (view *accountView, ownerID string, ok bool) {
	w.Header().Set("Cache-Control", "no-store")
	if h.opts.Accounts == nil {
		return nil, "", true
	}
	account, ok := signedInAccount(w, r)
	if !ok {
		return nil, "", false
	}
	v, err := h.accountView(r.Context(), account)
	if err != nil {
		writeStatusError(w, err)
		return nil, "", false
	}
	return &v, account.ID, true
}

// writeDone answers a request that leaves nothing to show.
func writeDone(w http.ResponseWriter, err error) {
	if err != nil {
		writeStatusError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// anonymousAPI lists the routes that work without an account: health, the
// payment webhook (signed instead), restoring an account from its key, and reading a forum by its link.
func anonymousAPI(r *http.Request) bool {
	if r.Method == http.MethodGet && strings.HasPrefix(r.URL.Path, "/api/sessions/") {
		return !strings.HasSuffix(r.URL.Path, "/guests")
	}
	switch r.URL.Path {
	case "/api/health", billingEventPath, "/api/account/restore":
		return true
	}
	return false
}

// gate runs the CSRF origin check and the account check for /api/ routes.
func (h *apiHandler) gate(next http.Handler) http.Handler {
	api := compressed(h.accountGate(next))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/api/") {
			next.ServeHTTP(w, r)
			return
		}
		api.ServeHTTP(w, r)
	})
}

func (h *apiHandler) accountGate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if changesState(r.Method) && r.URL.Path != billingEventPath && crossOrigin(r) {
			writeCoded(w, http.StatusForbidden, "cross_origin", "외부 사이트의 요청은 허용하지 않아요.")
			return
		}
		if changesState(r.Method) && r.URL.Path != billingEventPath {
			if err := h.limits.writes.Allow(app.VisitorKey(r.RemoteAddr)); err != nil {
				writeStatusError(w, err)
				return
			}
		}
		if h.opts.Accounts == nil || anonymousAPI(r) {
			next.ServeHTTP(w, r)
			return
		}

		ctx := r.Context()
		if h.opts.Personal != nil {
			next.ServeHTTP(w, r.WithContext(withAccount(ctx, h.opts.Personal.Owner)))
			return
		}
		account, err := h.opts.Accounts.Find(ctx, accountKey(r))
		switch {
		case err == nil:
		case errors.Is(err, domain.ErrNotFound) && r.Method == http.MethodGet && opensAccount[r.URL.Path]:
			// Only the request a page sends first opens an account. Its other first requests are refused below,
			// so a burst of parallel requests does not open several accounts.
			if err := h.limits.newcomers.Allow(app.VisitorKey(r.RemoteAddr)); err != nil {
				writeStatusError(w, err)
				return
			}
			opened, key, openErr := h.opts.Accounts.Open(ctx)
			if openErr != nil {
				writeStatusError(w, openErr)
				return
			}
			setAccountCookie(w, r, key)
			account = opened
		case errors.Is(err, domain.ErrNotFound):
			writeCoded(w, http.StatusUnauthorized, "no_account", "새로고침해 주세요.")
			return
		default:
			writeStatusError(w, err)
			return
		}
		next.ServeHTTP(w, r.WithContext(withAccount(ctx, account)))
	})
}

// owned lets only the account that opened a forum change it. Reads stay open to anyone with the link.
func (h *apiHandler) owned(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if h.opts.Accounts == nil {
			next(w, r)
			return
		}
		account, ok := signedInAccount(w, r)
		if !ok {
			return
		}
		o := h.orch(w)
		if o == nil {
			return
		}
		owner, err := o.OwnerOf(r.Context(), r.PathValue("id"))
		if err != nil {
			writeStatusError(w, err)
			return
		}
		if owner != account.ID {
			writeCoded(w, http.StatusForbidden, "not_owner", "포럼 개설자만 변경할 수 있어요.")
			return
		}
		next(w, r)
	}
}

func changesState(method string) bool {
	return method != http.MethodGet && method != http.MethodHead && method != http.MethodOptions
}

// crossOrigin reports a browser request from another host, the usual shape of a forged form post.
func crossOrigin(r *http.Request) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return false
	}
	u, err := url.Parse(origin)
	return err != nil || !strings.EqualFold(u.Host, r.Host)
}

func accountKey(r *http.Request) string {
	if c, err := r.Cookie(accountCookie); err == nil {
		return c.Value
	}
	return ""
}

// setAccountCookie keeps the key in an HttpOnly cookie; scripts on the page cannot read it.
func setAccountCookie(w http.ResponseWriter, r *http.Request, key string) {
	writeAccountCookie(w, r, key, accountCookieAge)
}

func clearAccountCookie(w http.ResponseWriter, r *http.Request) { writeAccountCookie(w, r, "", -1) }

func writeAccountCookie(w http.ResponseWriter, r *http.Request, key string, maxAge int) {
	http.SetCookie(w, &http.Cookie{
		Name:     accountCookie,
		Value:    key,
		Path:     "/",
		MaxAge:   maxAge,
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
		Secure:   isHTTPS(r),
	})
}
