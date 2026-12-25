package httpadapter_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	httpadapter "ai-forum/internal/adapters/http"
	"ai-forum/internal/adapters/mock"
	"ai-forum/internal/adapters/sqlite"
	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

// fakeBilling rejects every event, as a provider does when the signature is wrong.
type fakeBilling struct{}

func (fakeBilling) CheckoutURL(context.Context, domain.Account, domain.PlanID) (string, error) {
	return "https://pay.example/checkout", nil
}

func (fakeBilling) PortalURL(context.Context, domain.Account) (string, error) {
	return "https://pay.example/portal", nil
}

func (fakeBilling) ParseEvent(http.Header, []byte) (domain.PlanChange, bool, error) {
	return domain.PlanChange{}, false, errors.New("signature mismatch")
}

type failingGuests struct{}

func (failingGuests) Invite(context.Context, string) (string, time.Time, error) {
	return "", time.Time{}, errors.New("database locked: table seat_invites")
}

func (failingGuests) Seats(context.Context, string) ([]domain.Seat, error) { return nil, nil }

type accountServer struct {
	url string
}

func newAccountServer(t *testing.T, billing domain.BillingGateway, guests httpadapter.Inviter) accountServer {
	t.Helper()
	store, err := sqlite.Open(t.TempDir() + "/accounts-http.db")
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = store.Close() })

	hub := httpadapter.NewHub()
	orch := app.NewOrchestrator(store, mock.NewDriver(), app.DefaultChoreographyTranslator{}, hub)
	t.Cleanup(orch.StopAutoLoops)
	svc := app.NewServiceWithStore(store)
	svc.SetOrchestrator(orch)

	accounts := app.NewAccounts(store, billing, app.WithClock(time.Now))
	rooms := app.NewRooms(store, hub)
	handler := httpadapter.NewHandlerWithOptions(svc, fstest.MapFS{}, httpadapter.HandlerOptions{
		Hub:         hub,
		BuildLineup: mock.BuildLineupForTopic,
		Accounts:    accounts,
		Guests:      guests,
		Rooms:       rooms,
		Lobby:       app.NewLobby(orch, rooms),
		Removal:     app.NewAccountRemoval(store, func() {}, orch, rooms),
	})
	srv := httptest.NewServer(handler)
	t.Cleanup(srv.Close)
	return accountServer{url: srv.URL}
}

// visitor is a browser: it keeps the account cookie between requests.
func visitor(t *testing.T) *http.Client {
	t.Helper()
	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatalf("cookie jar: %v", err)
	}
	return &http.Client{Jar: jar}
}

type response struct {
	status int
	body   []byte
	header http.Header
}

func (s accountServer) do(t *testing.T, c *http.Client, method, path string, body any, headers map[string]string) response {
	t.Helper()
	var reader io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			t.Fatalf("marshal body: %v", err)
		}
		reader = bytes.NewReader(raw)
	}
	req, err := http.NewRequestWithContext(t.Context(), method, s.url+path, reader)
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	resp, err := c.Do(req)
	if err != nil {
		t.Fatalf("%s %s: %v", method, path, err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	return response{status: resp.StatusCode, body: raw, header: resp.Header}
}

func cookieValue(h http.Header) string {
	return strings.TrimPrefix(strings.SplitN(h.Get("Set-Cookie"), ";", 2)[0], "aiforum_key=")
}

func (r response) code(t *testing.T) string {
	t.Helper()
	var out struct {
		Code string `json:"code"`
	}
	_ = json.Unmarshal(r.body, &out)
	return out.Code
}

func TestData003NoKeyOnlyGetAccountOpensAnAccount(t *testing.T) {
	t.Parallel()
	s := newAccountServer(t, nil, nil)
	c := visitor(t)

	if got := s.do(t, c, http.MethodGet, "/api/sessions", nil, nil); got.status != http.StatusUnauthorized || got.code(t) != "no_account" {
		t.Fatalf("no key: want 401 no_account, got %d %s", got.status, got.body)
	}
	if got := s.do(t, c, http.MethodPost, "/api/analyses", map[string]string{"topic": "x"}, nil); got.status != http.StatusUnauthorized {
		t.Fatalf("no key on a write: want 401, got %d", got.status)
	}

	opened := s.do(t, c, http.MethodGet, "/api/account", nil, nil)
	if opened.status != http.StatusOK {
		t.Fatalf("GET /api/account: want 200, got %d %s", opened.status, opened.body)
	}
	cookie := opened.header.Get("Set-Cookie")
	for _, want := range []string{"aiforum_key=", "HttpOnly", "SameSite=Lax", "Path=/", "Max-Age=31536000"} {
		if !strings.Contains(cookie, want) {
			t.Fatalf("cookie %q lacks %q", cookie, want)
		}
	}
	if strings.Contains(cookie, "Secure") {
		t.Fatalf("plain HTTP must not set a Secure cookie: %q", cookie)
	}
	if got := s.do(t, c, http.MethodGet, "/api/sessions", nil, nil); got.status != http.StatusOK {
		t.Fatalf("with the cookie: want 200, got %d", got.status)
	}
}

// Accounts need no sign-up, so opening them without end must not fill the disk.
func TestCost002AccountsCannotBeOpenedWithoutEnd(t *testing.T) {
	s := newAccountServer(t, nil, nil)
	for range 600 {
		if r := s.do(t, http.DefaultClient, http.MethodGet, "/api/account", nil, nil); r.status == http.StatusTooManyRequests {
			if r.code(t) != "slow_down" || r.header.Get("Retry-After") == "" {
				t.Fatalf("언제 다시 할지 알 수 없다: %s", r.body)
			}
			return
		}
	}
	t.Fatal("계정을 끝없이 열 수 있다")
}

// FORUM-011. 지운 열쇠는 브라우저에서도 사라지고, 다시 오면 새 사람이다.
func TestForum011DeletedAccountStartsOver(t *testing.T) {
	t.Parallel()
	s := newAccountServer(t, nil, nil)
	c := visitor(t)
	old := cookieValue(s.do(t, c, http.MethodGet, "/api/account", nil, nil).header)
	gone := s.do(t, c, http.MethodDelete, "/api/account", nil, nil)
	if gone.status != http.StatusNoContent || cookieValue(gone.header) != "" {
		t.Fatalf("delete: want 204 and a cleared key, got %d %v", gone.status, gone.header)
	}
	if fresh := cookieValue(s.do(t, c, http.MethodGet, "/api/account", nil, nil).header); fresh == "" || fresh == old {
		t.Fatal("the next visit must open another account")
	}
}

func TestForum006OnlyTheOpenerChangesAForum(t *testing.T) {
	t.Parallel()
	s := newAccountServer(t, nil, nil)
	owner, guest := visitor(t), visitor(t)
	ownerKey := cookieValue(s.do(t, owner, http.MethodGet, "/api/account", nil, nil).header)
	s.do(t, guest, http.MethodGet, "/api/account", nil, nil)

	created := s.do(t, owner, http.MethodPost, "/api/sessions", map[string]string{"topic": "사무실 이전"}, nil)
	if created.status != http.StatusCreated {
		t.Fatalf("create: %d %s", created.status, created.body)
	}
	var snap domain.SessionSnapshot
	if err := json.Unmarshal(created.body, &snap); err != nil {
		t.Fatalf("decode snapshot: %v", err)
	}
	path := "/api/sessions/" + snap.Session.ID

	if got := s.do(t, guest, http.MethodPost, path+"/start", nil, nil); got.status != http.StatusForbidden || got.code(t) != "not_owner" {
		t.Fatalf("guest start: want 403 not_owner, got %d %s", got.status, got.body)
	}
	if got := s.do(t, owner, http.MethodPost, path+"/start", nil, nil); got.status != http.StatusOK {
		t.Fatalf("owner start: want 200, got %d %s", got.status, got.body)
	}

	if got := s.do(t, guest, http.MethodGet, path+"/snapshot", nil, nil); got.status != http.StatusOK {
		t.Fatalf("guest read: want 200, got %d", got.status)
	}
	if strings.Contains(string(created.body), ownerKey) {
		t.Fatal("snapshot must not leak the key")
	}
	if list := s.do(t, guest, http.MethodGet, "/api/sessions", nil, nil); strings.Contains(string(list.body), snap.Session.ID) {
		t.Fatal("list must return only the account's own forums")
	}

	// FORUM-010: only the opener deletes, and only once.
	for _, step := range []struct {
		who  *http.Client
		want int
	}{{guest, http.StatusForbidden}, {owner, http.StatusNoContent}, {owner, http.StatusNotFound}} {
		if got := s.do(t, step.who, http.MethodDelete, path, nil, nil); got.status != step.want {
			t.Fatalf("delete: want %d, got %d %s", step.want, got.status, got.body)
		}
	}
}

func TestForum006CrossOriginFormPostIsRefused(t *testing.T) {
	t.Parallel()
	s := newAccountServer(t, nil, nil)
	c := visitor(t)
	s.do(t, c, http.MethodGet, "/api/account", nil, nil)

	host := strings.TrimPrefix(s.url, "http://")
	forged := s.do(t, c, http.MethodPost, "/api/sessions", map[string]string{"topic": "x"}, map[string]string{"Origin": "https://evil.example"})
	if forged.status != http.StatusForbidden || forged.code(t) != "cross_origin" {
		t.Fatalf("forged origin: want 403 cross_origin, got %d %s", forged.status, forged.body)
	}
	same := s.do(t, c, http.MethodPost, "/api/sessions", map[string]string{"topic": "x"}, map[string]string{"Origin": "http://" + host})
	if same.status != http.StatusCreated {
		t.Fatalf("same origin: want 201, got %d %s", same.status, same.body)
	}
}

func TestForum006UnexpectedErrorsHideTheirDetail(t *testing.T) {
	t.Parallel()
	s := newAccountServer(t, nil, failingGuests{})
	c := visitor(t)
	s.do(t, c, http.MethodGet, "/api/account", nil, nil)
	created := s.do(t, c, http.MethodPost, "/api/sessions", map[string]string{"topic": "x"}, nil)
	var snap domain.SessionSnapshot
	_ = json.Unmarshal(created.body, &snap)

	got := s.do(t, c, http.MethodPost, "/api/sessions/"+snap.Session.ID+"/invite", nil, nil)
	if got.status != http.StatusInternalServerError {
		t.Fatalf("want 500, got %d %s", got.status, got.body)
	}
	if strings.Contains(string(got.body), "database") || !strings.Contains(string(got.body), "요청을 처리하지 못했어요.") {
		t.Fatalf("500 must hide internal text, got %s", got.body)
	}
}

func TestForum006BillingRejectsForgedEventsAndFreePlanCheckout(t *testing.T) {
	t.Parallel()
	s := newAccountServer(t, fakeBilling{}, nil)
	c := visitor(t)
	s.do(t, c, http.MethodGet, "/api/account", nil, nil)

	forged := s.do(t, c, http.MethodPost, "/api/billing/events", map[string]string{"type": "plan.changed"}, nil)
	if forged.status != http.StatusBadRequest || forged.code(t) != "invalid_event" {
		t.Fatalf("forged event: want 400 invalid_event, got %d %s", forged.status, forged.body)
	}
	free := s.do(t, c, http.MethodPost, "/api/account/checkout", map[string]string{"plan": "free"}, nil)
	if free.status != http.StatusBadRequest || free.code(t) != "invalid_plan" {
		t.Fatalf("free checkout: want 400 invalid_plan, got %d %s", free.status, free.body)
	}
	paid := s.do(t, c, http.MethodPost, "/api/account/checkout", map[string]string{"plan": "lite"}, nil)
	if paid.status != http.StatusOK || !strings.Contains(string(paid.body), "pay.example/checkout") {
		t.Fatalf("paid checkout: want 200 with url, got %d %s", paid.status, paid.body)
	}
}
