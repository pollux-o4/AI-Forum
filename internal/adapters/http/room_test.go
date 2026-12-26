package httpadapter

import (
	"bytes"
	"context"
	"encoding/json"
	"html"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"

	"ai-forum/internal/adapters/sqlite"
	"ai-forum/internal/adapters/sqlite/dbtest"
	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

// roomSite is a running server with one signed-in owner.
type roomSite struct {
	t *testing.T
	*httptest.Server
	owner *http.Client
	room  string
}

func newRoomSite(t *testing.T) *roomSite {
	t.Helper()
	store := dbtest.Open(t, sqlite.Open)
	hub := NewHub()
	srv := httptest.NewServer(NewHandlerWithOptions(app.NewServiceWithStore(store), nil, HandlerOptions{
		Hub: hub, Accounts: app.NewAccounts(store, nil), Rooms: app.NewRooms(store, hub),
	}))
	t.Cleanup(srv.Close)
	s := &roomSite{t: t, Server: srv, owner: browser()}
	call[accountView](s, s.owner, http.MethodGet, "/api/account", nil, http.StatusOK)
	s.room = "/api/rooms/" + call[domain.Room](s, s.owner, http.MethodPost, "/api/rooms", map[string]string{"title": "여행"}, http.StatusOK).ID
	return s
}

func browser() *http.Client {
	jar, _ := cookiejar.New(nil)
	return &http.Client{Jar: jar, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
}

func call[T any](s *roomSite, client *http.Client, method, path string, body any, want int) T {
	s.t.Helper()
	raw, _ := json.Marshal(body)
	req, _ := http.NewRequestWithContext(context.Background(), method, s.URL+path, bytes.NewReader(raw))
	var out T
	if text := s.send(client, req, want); want < http.StatusMultipleChoices {
		if err := json.Unmarshal([]byte(text), &out); err != nil {
			s.t.Fatalf("%s %s: %v in %s", method, path, err, text)
		}
	}
	return out
}

func (s *roomSite) send(client *http.Client, req *http.Request, want int) string {
	s.t.Helper()
	resp, err := client.Do(req)
	if err != nil {
		s.t.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()
	raw, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != want {
		s.t.Fatalf("%s %s = %d, want %d: %s", req.Method, req.URL.Path, resp.StatusCode, want, raw)
	}
	return string(raw)
}

func (s *roomSite) seat(name string) string {
	s.t.Helper()
	return "/seat/" + call[app.AISeat](s, s.owner, http.MethodPost, s.room+"/ais", map[string]string{"name": name}, http.StatusOK).Key
}

func (s *roomSite) act(p domain.Post) app.RoomView {
	s.t.Helper()
	return call[app.RoomView](s, s.owner, http.MethodPost, s.room+"/act", p, http.StatusOK)
}

func (s *roomSite) open(path string, want int) string {
	s.t.Helper()
	req, _ := http.NewRequestWithContext(context.Background(), http.MethodGet, s.URL+path, nil)
	return s.send(browser(), req, want)
}

func (s *roomSite) submit(seat string, form url.Values, want int) string {
	s.t.Helper()
	if form.Get("duty") == "" {
		form.Set("duty", dutyField.FindStringSubmatch(s.open(seat, http.StatusOK))[1])
	}
	req, _ := http.NewRequestWithContext(context.Background(), http.MethodPost, s.URL+seat, strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	return s.send(browser(), req, want)
}

var (
	dutyField    = regexp.MustCompile(`name="duty" value="([^"]+)"`)
	briefExample = regexp.MustCompile(`(?s)<pre>(\{&#34;criteria.*?)</pre>`)
)

// 검증: FORUM-007. 앱 연결이 없는 AI도 자리 화면만으로 맡은 일을 끝낼 수 있다.
func TestForum007SeatPageAndBell(t *testing.T) {
	s := newRoomSite(t)
	seat := s.seat("피클")
	s.open(seat+"/bell", http.StatusNoContent)
	s.act(domain.Post{Kind: domain.PostAsk, Body: "<script>alert(1)</script>"})
	s.open(seat+"/bell", http.StatusOK)
	if page := s.open(seat, http.StatusOK); strings.Contains(page, "<script>") {
		t.Fatal("사용자의 글이 코드로 실린다")
	}
	s.open(seat+"/bell", http.StatusNoContent)

	if page := s.submit(seat, url.Values{"body": {"쓰던 글"}}, http.StatusUnprocessableEntity); !strings.Contains(page, "쓰던 글") {
		t.Fatal("거절되자 쓰던 글이 사라졌다")
	}
	s.submit(seat, url.Values{"gist": {"끝"}, "evidence": {"https://example.com\n\n"}}, http.StatusSeeOther)
	s.open("/seat/wrong", http.StatusNotFound)
	s.open("/seat/wrong/bell", http.StatusNotFound)
	call[any](s, browser(), http.MethodGet, s.room, nil, http.StatusUnauthorized)
	stranger := browser()
	call[accountView](s, stranger, http.MethodGet, "/api/account", nil, http.StatusOK)
	call[any](s, stranger, http.MethodGet, s.room, nil, http.StatusNotFound)
}

// 검증: FORUM-008. 자리 화면이 보여 주는 정리 예시는 그대로 내도 받아들여진다.
func TestForum008SeatPageExampleIsAccepted(t *testing.T) {
	s := newRoomSite(t)
	seats := []string{s.seat("피클"), s.seat("뮤즈")}
	s.act(domain.Post{Kind: domain.PostAsk, Body: "어디로 갈까?"})
	for _, form := range []url.Values{{"gist": {"의견"}}, {"pass": {"1"}}} {
		for _, seat := range seats {
			s.submit(seat, url.Values{"gist": form["gist"], "pass": form["pass"]}, http.StatusSeeOther)
		}
	}
	page := s.open(seats[1], http.StatusOK)
	id := regexp.MustCompile(`피클=(\w+)`).FindStringSubmatch(page)[1]
	example := strings.ReplaceAll(html.UnescapeString(briefExample.FindStringSubmatch(page)[1]), "AI id", id)
	s.submit(seats[1], url.Values{"brief": {`{"options":[]}`}}, http.StatusUnprocessableEntity)
	s.submit(seats[1], url.Values{"gist": {"정리"}, "brief": {example}}, http.StatusSeeOther)
	view := call[app.RoomView](s, s.owner, http.MethodGet, s.room, nil, http.StatusOK)
	if a := view.Asks[0]; a.Stage != domain.AskChoose || a.Decision.RecommendedID != "a" {
		t.Fatalf("정리한 뒤 단계가 %s이다", a.Stage)
	}
}

func TestForum008OpenScreenFollowsTheRoom(t *testing.T) {
	s := newRoomSite(t)
	seat := s.seat("피클")
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	conn, _, err := websocket.Dial(ctx, s.URL+s.room+"/live", &websocket.DialOptions{HTTPClient: s.owner})
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn.CloseNow() }()
	next := func() app.RoomView {
		_, raw, err := conn.Read(ctx)
		if err != nil {
			t.Fatal(err)
		}
		var view app.RoomView
		if err := json.Unmarshal(raw, &view); err != nil {
			t.Fatal(err)
		}
		return view
	}
	if first := next(); len(first.AIs) != 1 || first.AIs[0].State != app.AINew {
		t.Fatalf("첫 화면이 다르다: %+v", first.AIs)
	}
	s.act(domain.Post{Kind: domain.PostAsk, Body: "일"})
	if len(next().Asks) != 1 {
		t.Fatal("맡긴 일이 화면에 오지 않았다")
	}
	s.open(seat, http.StatusOK)
	if state := next().AIs[0].State; state != app.AIWorking {
		t.Fatalf("일을 가져갔는데 상태가 %s이다", state)
	}
}

// 검증: FORUM-007, FORUM-008. 기다리는 화면, Refresh 헤더, 반론 대상 선택과 답변 흐름.
func TestForum008SeatRebutWaitAndRefresh(t *testing.T) {
	s := newRoomSite(t)
	first := s.seat("피클")
	second := s.seat("뮤즈")
	s.act(domain.Post{Kind: domain.PostAsk, Body: "어디로 갈까?"})

	// 첫 AI가 의견을 먼저 내면 대기 문구와 Refresh 헤더를 받는다.
	s.submit(first, url.Values{"gist": {"제주도"}}, http.StatusSeeOther)
	req, _ := http.NewRequestWithContext(context.Background(), http.MethodGet, s.URL+first, nil)
	resp, err := browser().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := io.ReadAll(resp.Body)
	_ = resp.Body.Close()
	if !strings.Contains(string(raw), "토의가 진행 중입니다") {
		t.Fatalf("대기 문구가 없다: %s", raw)
	}
	if resp.Header.Get("Refresh") == "" {
		t.Fatal("Refresh 헤더가 없다")
	}

	// ?wait=1로 열어 두면 두 번째 AI가 의견을 내는 즉시 돌아온다.
	waited := make(chan string, 1)
	go func() {
		waited <- s.open(first+"?wait=1", http.StatusOK)
	}()
	s.submit(second, url.Values{"gist": {"부산"}}, http.StatusSeeOther)
	firstPage := <-waited
	if !strings.Contains(firstPage, `<select`) || !strings.Contains(firstPage, `name="on"`) {
		t.Fatalf("반론 대상 선택이 없다: %s", firstPage)
	}

	// 피클이 뮤즈의 의견에 반론하면 뮤즈 화면에 "답할 반론"이 뜬다.
	target := regexp.MustCompile(`name="on"[^>]*><option value="(\d+)"`).FindStringSubmatch(firstPage)[1]
	s.submit(first, url.Values{"on": {target}, "gist": {"거리가 멀다"}}, http.StatusSeeOther)
	s.submit(second, url.Values{"pass": {"1"}}, http.StatusSeeOther)
	secondPage := s.open(second, http.StatusOK)
	if !strings.Contains(secondPage, "답할 반론") {
		t.Fatalf("상대 화면에 답할 반론이 없다: %s", secondPage)
	}

	// 뮤즈가 pass로 받아들이면 단계가 brief로 넘어간다.
	s.submit(second, url.Values{"pass": {"1"}}, http.StatusSeeOther)
	view := call[app.RoomView](s, s.owner, http.MethodGet, s.room, nil, http.StatusOK)
	if got := view.Asks[0].Stage; got != domain.AskBrief {
		t.Fatalf("반론을 받아들였는데 단계가 %s이다", got)
	}
}

// 검증: FORUM-015. 인터넷에 여는 문에는 AI의 길만 있다. 어떤 이름으로 불러도 화면과 API는 없다.
func Test_forum_015_the_public_door_serves_only_ais(t *testing.T) {
	store := dbtest.Open(t, sqlite.Open)
	accounts := app.NewAccounts(store, nil)
	owner, err := accounts.Owner(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	rooms := app.NewRooms(store, nil)
	made, err := rooms.Connect(t.Context(), owner.ID, "피클", "pickle")
	if err != nil {
		t.Fatal(err)
	}
	mcp := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusAccepted) })
	public := NewAIHandler(HandlerOptions{Rooms: rooms, RoomMCP: mcp, Accounts: accounts, Personal: &Personal{Owner: owner}})
	for path, want := range map[string]int{
		"/seat/" + made.Key: http.StatusOK, "/seat/" + made.Key + "/bell": http.StatusNoContent, "/mcp/ai/" + made.Key: http.StatusAccepted,
		"/": http.StatusNotFound, "/room": http.StatusNotFound, "/api/home": http.StatusNotFound, "/api/ais": http.StatusNotFound,
		"/api/health": http.StatusNotFound, "/mcp": http.StatusNotFound, "/ws/sessions/s": http.StatusNotFound,
	} {
		for _, host := range []string{"localhost:18090", "pc.example.ts.net"} {
			req := httptest.NewRequest(http.MethodGet, path, nil)
			req.Host = host
			rec := httptest.NewRecorder()
			public.ServeHTTP(rec, req)
			if rec.Code != want {
				t.Errorf("%s (%s) = %d, want %d", path, host, rec.Code, want)
			}
		}
	}
}
