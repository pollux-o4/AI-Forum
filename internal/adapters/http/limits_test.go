package httpadapter

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"ai-forum/internal/domain"
)

func from(method, path, addr string) *http.Request {
	r := httptest.NewRequest(method, path, http.NoBody)
	r.RemoteAddr = addr
	return r
}

func TestCost002OneVisitorCannotUseUpTheMachine(t *testing.T) {
	served := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) })
	h := &apiHandler{limits: newVisitorLimits()}
	gate := h.accountGate(served)
	ask := func(method, addr string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		gate.ServeHTTP(w, from(method, "/api/rooms", addr))
		return w
	}
	const attacker, neighbour = "203.0.113.7:1", "203.0.113.8:1"
	refused := false
	for range 10 * writesBurst {
		if w := ask(http.MethodPost, attacker); w.Code == http.StatusTooManyRequests {
			refused = w.Header().Get("Retry-After") != ""
			break
		}
	}
	if !refused {
		t.Fatal("끝없는 쓰기가 막히지 않았다")
	}
	if w := ask(http.MethodPost, neighbour); w.Code != http.StatusNoContent {
		t.Fatalf("다른 사람까지 막혔다: %d", w.Code)
	}
	if w := ask(http.MethodGet, attacker); w.Code != http.StatusNoContent {
		t.Fatalf("읽기까지 막혔다: %d", w.Code)
	}
}

func TestCost002HeldConnectionsAreCountedPerVisitor(t *testing.T) {
	streams := newOpenStreams(2)
	r := from(http.MethodGet, "/ws/sessions/s", "203.0.113.7:1")
	leave, _ := streams.enter(r)
	if _, ok := streams.enter(r); !ok {
		t.Fatal("두 번째 화면이 거절됐다")
	}
	if _, ok := streams.enter(r); ok {
		t.Fatal("셋째도 열렸다")
	}
	if _, ok := streams.enter(from(http.MethodGet, "/", "203.0.113.8:1")); !ok {
		t.Fatal("다른 사람까지 막혔다")
	}
	leave()
	if _, ok := streams.enter(r); !ok {
		t.Fatal("닫은 자리를 다시 쓰지 못한다")
	}
}

func TestForum001ScreenThatFallsBehindIsCutOffAlone(t *testing.T) {
	hub := NewHub()
	stalled, lively := false, false
	hub.subscribe("s", func() { stalled = true })
	quick := hub.subscribe("s", func() { lively = true })
	for range wsClientQueueCap + 1 {
		hub.Publish("s", domain.WsMessage{Type: domain.WsSessionUpdate})
		<-quick.send
	}
	if !stalled || lively {
		t.Fatalf("밀린 화면 끊김 %v, 따라오는 화면 끊김 %v", stalled, lively)
	}
}
