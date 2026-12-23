package httpadapter

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"testing/fstest"
	"time"

	"github.com/coder/websocket"

	"ai-forum/internal/adapters/mock"
	"ai-forum/internal/adapters/sqlite"
	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

func TestHubPublishConcurrentUnsubscribe(t *testing.T) {
	hub := NewHub()
	const iterations = 200
	for range iterations {
		c := hub.subscribe("sess-race", func() {})
		start := make(chan struct{})
		var wg sync.WaitGroup
		wg.Add(2)
		go func() {
			defer wg.Done()
			<-start
			hub.unsubscribe("sess-race", c)
		}()
		go func() {
			defer wg.Done()
			<-start
			hub.Publish("sess-race", map[string]string{"msg": "hello"})
		}()
		close(start)
		wg.Wait()
	}
}

func TestWebSocketOriginPolicy(t *testing.T) {
	store, err := sqlite.Open(t.TempDir() + "/ws-origin.db")
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = store.Close() })

	hub := NewHub()
	orch := app.NewOrchestrator(store, mock.NewDriver(), app.DefaultChoreographyTranslator{}, hub)
	t.Cleanup(orch.StopAutoLoops)

	svc := app.NewServiceWithStore(store)
	svc.SetOrchestrator(orch)
	h := NewHandlerWithOptions(svc, fstest.MapFS{"index.html": {Data: []byte("ok")}}, HandlerOptions{Hub: hub})
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)

	snap, err := orch.CreateSession(context.Background(), app.CreateSessionInput{
		Topic:        "Origin Test",
		Participants: mock.BuildLineupForTopic("Origin Test"),
	})
	if err != nil {
		t.Fatalf("create session: %v", err)
	}
	wsURL := "ws" + strings.TrimPrefix(srv.URL, "http") + "/ws/sessions/" + snap.Session.ID

	cases := []struct {
		name       string
		origin     string
		host       string
		wantStatus int
	}{
		{"no origin allowed", "", "", http.StatusSwitchingProtocols},
		{"same host origin allowed", srv.URL, "", http.StatusSwitchingProtocols},
		{"vite proxy keeps host allowed", "http://localhost:5173", "localhost:5173", http.StatusSwitchingProtocols},
		{"cross origin rejected 403", "https://evil.example", "", http.StatusForbidden},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			headers := http.Header{}
			if tc.origin != "" {
				headers.Set("Origin", tc.origin)
			}
			opts := &websocket.DialOptions{HTTPHeader: headers}
			if tc.host != "" {
				opts.Host = tc.host
			}
			conn, resp, err := websocket.Dial(context.Background(), wsURL, opts)
			if tc.wantStatus == http.StatusSwitchingProtocols {
				if err != nil {
					t.Fatalf("expected dial success, got err=%v resp=%v", err, resp)
				}
				_ = conn.Close(websocket.StatusNormalClosure, "ok")
				return
			}
			if err == nil {
				_ = conn.Close(websocket.StatusNormalClosure, "unexpected")
				t.Fatalf("expected status %d, dial succeeded", tc.wantStatus)
			}
			if resp == nil || resp.StatusCode != tc.wantStatus {
				t.Fatalf("expected status %d, got resp=%v err=%v", tc.wantStatus, resp, err)
			}
		})
	}
}

func TestHTTPBodyLimit413(t *testing.T) {
	store, err := sqlite.Open(t.TempDir() + "/body-limit.db")
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = store.Close() })

	orch := app.NewOrchestrator(store, mock.NewDriver(), app.DefaultChoreographyTranslator{}, nil)
	t.Cleanup(orch.StopAutoLoops)

	svc := app.NewServiceWithStore(store)
	svc.SetOrchestrator(orch)
	h := NewHandler(svc, fstest.MapFS{"index.html": {Data: []byte("ok")}})

	oversized := `{"topic":"` + strings.Repeat("a", (1<<20)+16) + `"}`
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/sessions", strings.NewReader(oversized))
	h.ServeHTTP(rec, req)

	if rec.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("expected 413, got %d (%s)", rec.Code, rec.Body.String())
	}
}

// The board's "답변 듣기" button sends an empty body: a speaker must answer, once.
func Test_forum_002_answer_button_without_body_makes_a_speaker_answer(t *testing.T) {
	store, err := sqlite.Open(t.TempDir() + "/answer.db")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.Close() })
	orch := app.NewOrchestrator(store, mock.NewDriver(), nil, nil)
	t.Cleanup(orch.StopAutoLoops)
	preset := mock.Presets()[0]
	snap, err := orch.CreateSession(t.Context(), app.CreateSessionInput{
		ID: "s", Topic: preset.Topic, Participants: preset.Participants,
		SeedQaItems: []domain.QaBoardItem{{Kind: domain.QuestionDeeper, Prompt: "왜?"}},
	})
	if err != nil {
		t.Fatal(err)
	}
	q := snap.QaItems[0].ID
	svc := app.NewServiceWithStore(store)
	svc.SetOrchestrator(orch)
	h := NewHandler(svc, fstest.MapFS{"index.html": {Data: []byte("ok")}})
	for i, want := range []int{http.StatusOK, http.StatusConflict} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/sessions/s/qa/"+q+"/answer", strings.NewReader("{}")))
		if rec.Code != want {
			t.Fatalf("request %d: got %d (%s), want %d", i+1, rec.Code, rec.Body, want)
		}
	}
	if item, err := store.GetQaItem(t.Context(), "s", q); err != nil || item.Answer == nil {
		t.Fatalf("answer not stored: %+v, %v", item, err)
	}
}

func TestForum007QuietScreenHearsFromTheServer(t *testing.T) {
	hub := NewHub()
	hub.pingEvery = time.Millisecond
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hub.serveStream(w, r, "room", nil)
	}))
	defer server.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	pinged := make(chan struct{}, 1)
	conn, _, err := websocket.Dial(ctx, server.URL, &websocket.DialOptions{
		OnPingReceived: func(context.Context, []byte) bool {
			select {
			case pinged <- struct{}{}:
			default:
			}
			return true
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn.CloseNow() }()
	conn.CloseRead(ctx)
	select {
	case <-pinged:
	case <-ctx.Done():
		t.Fatal("조용한 화면에 아무 신호도 오지 않았다")
	}
}
