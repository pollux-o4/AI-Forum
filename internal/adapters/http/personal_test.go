package httpadapter

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"ai-forum/internal/adapters/sqlite"
	"ai-forum/internal/adapters/sqlite/dbtest"
	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

// onePC has one program that answers every duty with the same file.
type onePC struct{ ready bool }

func (p *onePC) Apps() []app.LocalApp {
	return []app.LocalApp{{ID: "pc-codex", Name: "코덱스", Ready: p.ready}}
}
func (p *onePC) Check(context.Context) { p.ready = true }
func (p *onePC) Ask(context.Context, string, domain.Prompt) (domain.Completion, error) {
	return domain.Completion{JSON: json.RawMessage(`{"gist":"끝","files":[{"name":"계획 \"1\".html","content":"<script>x</script>"}]}`)}, nil
}

func newPersonalSite(t *testing.T) (*roomSite, *app.Rooms) {
	t.Helper()
	store, pc := dbtest.Open(t, sqlite.Open), &onePC{}
	accounts := app.NewAccounts(store, nil)
	owner, err := accounts.Owner(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if again, err := accounts.Owner(t.Context()); err != nil || again.ID != owner.ID {
		t.Fatalf("the owner changed: %v, %v", again, err)
	}
	hub := NewHub()
	rooms := app.NewRooms(store, hub, app.WithLocalRoommates(app.LocalRoommates{AIs: pc, Now: time.Now}))
	srv := httptest.NewServer(NewHandlerWithOptions(app.NewServiceWithStore(store), nil, HandlerOptions{
		Hub: hub, Accounts: accounts, Rooms: rooms, Lobby: app.NewLobby(rooms),
		Personal: &Personal{Owner: owner, AIs: pc, Hosts: []string{"pc.example.ts.net:8445"}},
	}))
	t.Cleanup(srv.Close)
	t.Cleanup(rooms.Close)
	return &roomSite{t: t, Server: srv, owner: browser()}, rooms
}

func Test_forum_014_every_device_is_the_owner(t *testing.T) {
	s, _ := newPersonalSite(t)
	phone, desktop := browser(), browser()
	ask := map[string]string{"question": "주말에 뭐 할까?"}
	call[any](s, phone, http.MethodPost, "/api/pc/check", nil, http.StatusOK)
	room := call[domain.Room](s, phone, http.MethodPost, "/api/rooms/begin", ask, http.StatusOK)
	home := call[homeResponse](s, desktop, http.MethodGet, "/api/home", nil, http.StatusOK)
	if len(home.Spaces) != 1 || home.Spaces[0].ID != room.ID || len(home.Account.PC) != 1 {
		t.Fatalf("got %+v", home)
	}
}

func Test_forum_014_only_known_names_are_answered(t *testing.T) {
	s, _ := newPersonalSite(t)
	for host, want := range map[string]int{
		"": http.StatusOK, "localhost:1": http.StatusOK, "[::1]:1": http.StatusOK, "PC.example.ts.net:8445": http.StatusOK,
		"evil.example": http.StatusMisdirectedRequest, "127.0.0.1.evil.example": http.StatusMisdirectedRequest, "pc.example.ts.net": http.StatusMisdirectedRequest,
	} {
		req, _ := http.NewRequestWithContext(t.Context(), http.MethodGet, s.URL+"/api/home", nil)
		req.Host = host
		s.send(s.owner, req, want)
	}
}

func Test_forum_014_files_are_saved_not_run(t *testing.T) {
	s, rooms := newPersonalSite(t)
	call[any](s, s.owner, http.MethodPost, "/api/pc/check", nil, http.StatusOK)
	room := call[domain.Room](s, s.owner, http.MethodPost, "/api/rooms", map[string]string{"title": "문서"}, http.StatusOK)
	base := "/api/rooms/" + room.ID
	call[any](s, s.owner, http.MethodPost, base+"/ais", map[string]string{"name": "아무 이름", "app": "pc-codex"}, http.StatusOK)
	call[any](s, s.owner, http.MethodPost, base+"/act", map[string]any{"kind": "ask", "body": "계획을 써 줘"}, http.StatusOK)
	rooms.Settle()
	resp, err := s.owner.Get(s.URL + base + "/posts/3/files/1") //nolint:noctx // a test
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()
	if h := resp.Header; resp.StatusCode != http.StatusOK || h.Get("Content-Type") != "application/octet-stream" ||
		h.Get("X-Content-Type-Options") != "nosniff" || !strings.HasPrefix(h.Get("Content-Disposition"), "attachment;") {
		t.Fatalf("%d %v", resp.StatusCode, h)
	}
	call[any](s, s.owner, http.MethodGet, base+"/posts/3/files/2", nil, http.StatusNotFound)
}
