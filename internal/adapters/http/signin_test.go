package httpadapter_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"testing/fstest"
	"time"

	httpadapter "ai-forum/internal/adapters/http"
	"ai-forum/internal/adapters/mock"
	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

type fakeAccountStore struct {
	mu       sync.Mutex
	accounts map[string]domain.Account
	keys     map[string]string
}

func newFakeAccountStore() *fakeAccountStore {
	return &fakeAccountStore{
		accounts: map[string]domain.Account{},
		keys:     map[string]string{},
	}
}

func (s *fakeAccountStore) CreateAccount(_ context.Context, a domain.Account, keyHash string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.accounts[a.ID] = a
	s.keys[keyHash] = a.ID
	return nil
}

func (s *fakeAccountStore) AddKey(_ context.Context, accountID, keyHash string, _ time.Time) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.keys[keyHash] = accountID
	return nil
}

func (s *fakeAccountStore) AccountByID(_ context.Context, id string) (domain.Account, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	a, ok := s.accounts[id]
	if !ok {
		return domain.Account{}, domain.ErrNotFound
	}
	return a, nil
}

func (s *fakeAccountStore) AccountByKey(_ context.Context, keyHash string) (domain.Account, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	id, ok := s.keys[keyHash]
	if !ok {
		return domain.Account{}, domain.ErrNotFound
	}
	return s.accounts[id], nil
}

func (s *fakeAccountStore) ChangePlan(context.Context, domain.PlanChange) error { return nil }
func (s *fakeAccountStore) Reserve(context.Context, domain.Reservation) error   { return nil }
func (s *fakeAccountStore) Refund(context.Context, string, string) error        { return nil }
func (s *fakeAccountStore) CreditsUsed(context.Context, string, time.Time) (int, error) {
	return 0, nil
}
func (s *fakeAccountStore) SaveAnalysis(context.Context, domain.Analysis) error { return nil }
func (s *fakeAccountStore) ListAnalyses(context.Context, string) ([]domain.Analysis, error) {
	return nil, nil
}
func (s *fakeAccountStore) DeleteAnalysis(context.Context, string, string) error {
	return domain.ErrNotFound
}

func (s *fakeAccountStore) AdoptIdentity(_ context.Context, currentID string, id domain.Identity, _ time.Time) (domain.Account, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	a, ok := s.accounts[currentID]
	if !ok {
		return domain.Account{}, errors.New("missing current account")
	}
	a.Kept = true
	a.Email = id.Email
	s.accounts[currentID] = a
	return a, nil
}

func newSignInTestServer(t *testing.T, idProvider domain.IdentityProvider) *httptest.Server {
	t.Helper()
	store := newFakeAccountStore()
	accounts := app.NewAccounts(store, nil, app.WithClock(time.Now))
	svc := app.NewService()
	handler := httpadapter.NewHandlerWithOptions(svc, fstest.MapFS{}, httpadapter.HandlerOptions{
		BuildLineup: mock.BuildLineupForTopic,
		Accounts:    accounts,
		Identity:    idProvider,
	})
	srv := httptest.NewServer(handler)
	t.Cleanup(srv.Close)
	return srv
}

func noRedirectClient(t *testing.T) *http.Client {
	t.Helper()
	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatalf("cookie jar: %v", err)
	}
	return &http.Client{
		Jar: jar,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
}

type fakeIdentity struct{}

func (fakeIdentity) Methods() []string { return []string{"kakao", "google"} }
func (fakeIdentity) StartURL(method, returnURL, challenge string) (string, error) {
	return "https://auth.example/authorize?provider=" + method + "&redirect_to=" + url.QueryEscape(returnURL) + "&code_challenge=" + challenge, nil
}
func (fakeIdentity) Exchange(context.Context, string, string) (domain.Identity, error) {
	return domain.Identity{Subject: "sub-1", Email: "jiwoo@example.com"}, nil
}

func TestForum009StartCallbackAndSignOut(t *testing.T) {
	t.Parallel()

	srv := newSignInTestServer(t, fakeIdentity{})
	c := noRedirectClient(t)

	// Open an unkept account.
	resp, err := c.Get(srv.URL + "/api/account")
	if err != nil {
		t.Fatalf("GET /api/account: %v", err)
	}
	resp.Body.Close()
	oldKey := cookieValue(resp.Header)

	// Unkept account cannot sign out.
	outReq, _ := http.NewRequestWithContext(t.Context(), http.MethodPost, srv.URL+"/api/account/sign-out", nil)
	outResp, err := c.Do(outReq)
	if err != nil {
		t.Fatalf("POST sign-out: %v", err)
	}
	outResp.Body.Close()
	if outResp.StatusCode != http.StatusConflict {
		t.Fatalf("unkept sign-out: want 409, got %d", outResp.StatusCode)
	}

	// Start with an unsafe back URL -> normalized to "/".
	startResp, err := c.Get(srv.URL + "/api/auth/start?method=kakao&back=//evil.example")
	if err != nil {
		t.Fatalf("GET start: %v", err)
	}
	startResp.Body.Close()
	if startResp.StatusCode != http.StatusFound {
		t.Fatalf("start: want 302, got %d", startResp.StatusCode)
	}
	if startResp.Header.Get("Cache-Control") != "no-store" {
		t.Fatal("start must set Cache-Control: no-store")
	}

	// Callback without sign-in cookie does not change the account.
	bare := noRedirectClient(t)
	u, _ := url.Parse(srv.URL)
	bare.Jar.SetCookies(u, []*http.Cookie{{Name: "aiforum_key", Value: oldKey}})
	noCookieResp, err := bare.Get(srv.URL + "/api/auth/callback?code=abc")
	if err != nil {
		t.Fatalf("GET callback without cookie: %v", err)
	}
	noCookieResp.Body.Close()
	if noCookieResp.StatusCode != http.StatusSeeOther || noCookieResp.Header.Get("Location") != "/?kept=0" {
		t.Fatalf("missing cookie callback: want 303 /?kept=0, got %d %q", noCookieResp.StatusCode, noCookieResp.Header.Get("Location"))
	}

	// Valid callback rotates the account key cookie and marks the account kept.
	cbResp, err := c.Get(srv.URL + "/api/auth/callback?code=abc")
	if err != nil {
		t.Fatalf("GET callback: %v", err)
	}
	cbResp.Body.Close()
	if cbResp.StatusCode != http.StatusSeeOther || cbResp.Header.Get("Location") != "/?kept=1" {
		t.Fatalf("callback: want 303 /?kept=1, got %d %q", cbResp.StatusCode, cbResp.Header.Get("Location"))
	}
	if cbResp.Header.Get("Cache-Control") != "no-store" {
		t.Fatal("callback must set Cache-Control: no-store")
	}
	var newKey string
	for _, sc := range cbResp.Header.Values("Set-Cookie") {
		if strings.HasPrefix(sc, "aiforum_key=") {
			newKey = strings.TrimPrefix(strings.SplitN(sc, ";", 2)[0], "aiforum_key=")
		}
	}
	if newKey == "" || newKey == oldKey {
		t.Fatalf("expected rotated account cookie, old=%q new=%q", oldKey, newKey)
	}

	// Account view says it is kept and how to sign in.
	accResp, err := c.Get(srv.URL + "/api/account")
	if err != nil {
		t.Fatalf("GET /api/account after sign-in: %v", err)
	}
	defer accResp.Body.Close()
	var view struct {
		Kept   bool     `json:"kept"`
		Email  string   `json:"email"`
		SignIn []string `json:"sign_in"`
	}
	if err := json.NewDecoder(accResp.Body).Decode(&view); err != nil {
		t.Fatalf("decode account: %v", err)
	}
	if !view.Kept || view.Email != "jiwoo@example.com" || len(view.SignIn) != 2 {
		t.Fatalf("unexpected account view: %+v", view)
	}

	// Kept account can sign out.
	outReq2, _ := http.NewRequestWithContext(t.Context(), http.MethodPost, srv.URL+"/api/account/sign-out", nil)
	outResp2, err := c.Do(outReq2)
	if err != nil {
		t.Fatalf("POST sign-out after keep: %v", err)
	}
	outResp2.Body.Close()
	if outResp2.StatusCode != http.StatusNoContent {
		t.Fatalf("kept sign-out: want 204, got %d", outResp2.StatusCode)
	}
}
