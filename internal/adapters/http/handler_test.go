package httpadapter_test

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/coder/websocket"

	httpadapter "ai-forum/internal/adapters/http"
	"ai-forum/internal/adapters/mock"
	"ai-forum/internal/adapters/sqlite"
	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

func TestSPAFallbackAndAPIBoundaries(t *testing.T) {
	staticFS := fstest.MapFS{
		"index.html":        {Data: []byte("<!doctype html><div id='root'>AI-Forum</div>")},
		"assets/app-123.js": {Data: []byte("console.log('ok');")},
	}

	h := httpadapter.NewHandler(app.NewService(), staticFS)

	t.Run("health endpoint returns json", func(t *testing.T) {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "/api/health", nil)
		h.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}
		if !strings.Contains(rec.Body.String(), `"status":"ok"`) {
			t.Fatalf("unexpected body: %s", rec.Body.String())
		}
	})

	t.Run("unknown api route stays 404", func(t *testing.T) {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "/api/unknown", nil)
		h.ServeHTTP(rec, req)

		if rec.Code != http.StatusNotFound {
			t.Fatalf("expected 404, got %d", rec.Code)
		}
	})

	t.Run("nested client route falls back to index.html on refresh", func(t *testing.T) {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "/session/demo-42", nil)
		h.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}
		if !strings.Contains(rec.Body.String(), "AI-Forum") {
			t.Fatalf("expected index.html body, got %s", rec.Body.String())
		}
	})

	t.Run("missing asset returns 404 instead of index.html", func(t *testing.T) {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "/assets/missing.js", nil)
		h.ServeHTTP(rec, req)

		if rec.Code != http.StatusNotFound {
			t.Fatalf("expected 404, got %d", rec.Code)
		}
	})
}

func TestE2EForumSessionWebSocketAndSQLite(t *testing.T) {
	store, err := sqlite.Open(t.TempDir() + "/e2e.db")
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = store.Close() })

	driver := mock.NewDriver()
	hub := httpadapter.NewHub()
	orch := app.NewOrchestrator(store, driver, app.DefaultChoreographyTranslator{}, hub)
	t.Cleanup(orch.StopAutoLoops)

	svc := app.NewServiceWithStore(store)
	svc.SetOrchestrator(orch)

	mockPresets := mock.Presets()
	presetDTOs := make([]httpadapter.PresetDTO, 0, len(mockPresets))
	for _, p := range mockPresets {
		presetDTOs = append(presetDTOs, httpadapter.PresetDTO{
			ID:            p.ID,
			Title:         p.Title,
			Topic:         p.Topic,
			Description:   p.Description,
			TensionAxes:   p.TensionAxes,
			CoreQuestions: p.CoreQuestions,
			Participants:  p.Participants,
			DefaultFrame:  p.DefaultFrame,
			SeedQaItems:   p.SeedQaItems,
		})
	}

	mcpCalled := false
	mcpHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mcpCalled = true
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"ok":true}`)
	})

	staticFS := fstest.MapFS{
		"index.html": {Data: []byte("<!doctype html><div id='root'>AI-Forum</div>")},
	}
	handler := httpadapter.NewHandlerWithOptions(svc, staticFS, httpadapter.HandlerOptions{
		Hub:         hub,
		MCPHandler:  mcpHandler,
		Presets:     presetDTOs,
		BuildLineup: mock.BuildLineupForTopic,
	})

	srv := httptest.NewServer(handler)
	t.Cleanup(srv.Close)

	doJSON := func(method, url string, body any, wantStatus int) []byte {
		t.Helper()
		var rdr io.Reader
		if body != nil {
			b, err := json.Marshal(body)
			if err != nil {
				t.Fatalf("marshal %s %s: %v", method, url, err)
			}
			rdr = bytes.NewReader(b)
		}
		req, err := http.NewRequest(method, srv.URL+url, rdr)
		if err != nil {
			t.Fatalf("new request: %v", err)
		}
		if body != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		resp, err := srv.Client().Do(req)
		if err != nil {
			t.Fatalf("%s %s failed: %v", method, url, err)
		}
		defer resp.Body.Close()
		data, _ := io.ReadAll(resp.Body)
		if resp.StatusCode != wantStatus {
			t.Fatalf("%s %s: want %d, got %d (%s)", method, url, wantStatus, resp.StatusCode, string(data))
		}
		return data
	}

	// 1. Presets endpoint
	presetsRaw := doJSON(http.MethodGet, "/api/presets", nil, http.StatusOK)
	var presets []httpadapter.PresetDTO
	if err := json.Unmarshal(presetsRaw, &presets); err != nil || len(presets) == 0 {
		t.Fatalf("expected non-empty presets, err=%v body=%s", err, string(presetsRaw))
	}

	// 2. Create session from preset
	createRaw := doJSON(http.MethodPost, "/api/sessions", map[string]any{
		"preset_id":    presets[0].ID,
		"control_mode": domain.ModeManualIntervention,
	}, http.StatusCreated)
	var snap domain.SessionSnapshot
	if err := json.Unmarshal(createRaw, &snap); err != nil {
		t.Fatalf("unmarshal create snapshot: %v", err)
	}
	sid := snap.Session.ID
	if sid == "" {
		t.Fatalf("expected non-empty session id")
	}

	// 3. Connect WebSocket and verify initial snapshot push
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	wsURL := "ws" + strings.TrimPrefix(srv.URL, "http") + "/ws/sessions/" + sid
	conn, _, err := websocket.Dial(ctx, wsURL, nil)
	if err != nil {
		t.Fatalf("websocket dial: %v", err)
	}
	defer func() { _ = conn.Close(websocket.StatusNormalClosure, "done") }()

	_, initRaw, err := conn.Read(ctx)
	if err != nil {
		t.Fatalf("read initial ws snapshot: %v", err)
	}
	var initMsg domain.WsMessage
	if err := json.Unmarshal(initRaw, &initMsg); err != nil {
		t.Fatalf("unmarshal ws init: %v", err)
	}
	if initMsg.Type != domain.WsSnapshot || initMsg.SessionID != sid {
		t.Fatalf("unexpected ws init message: %+v", initMsg)
	}

	// 4. Start & step & mode & intervene
	doJSON(http.MethodPost, "/api/sessions/"+sid+"/start", nil, http.StatusOK)
	doJSON(http.MethodPost, "/api/sessions/"+sid+"/step", nil, http.StatusOK)
	doJSON(http.MethodPost, "/api/sessions/"+sid+"/mode", map[string]any{
		"control_mode": domain.ModeManualIntervention,
	}, http.StatusOK)
	doJSON(http.MethodPost, "/api/sessions/"+sid+"/intervene", map[string]any{
		"kind":    domain.InterventionInjectIssue,
		"content": "실제 전환 비용을 중심으로 논의해 주세요.",
	}, http.StatusOK)

	// 5. Q&A submit, contribution, upvote, answer
	qaRaw := doJSON(http.MethodPost, "/api/sessions/"+sid+"/qa", map[string]any{
		"kind":   domain.QuestionCounterOpinion,
		"prompt": "초기 도입 시 보안 검증은 어떻게 자동화합니까?",
	}, http.StatusCreated)
	var qaItem domain.QaBoardItem
	if err := json.Unmarshal(qaRaw, &qaItem); err != nil {
		t.Fatalf("unmarshal qa item: %v", err)
	}
	doJSON(http.MethodPost, "/api/sessions/"+sid+"/qa/"+qaItem.ID+"/contributions", map[string]any{
		"author_id": presets[0].Participants[0].ID,
		"kind":      domain.ContributionExperience,
		"body":      "CI 단계에서 SAST와 SBOM 검사를 의무화하는 사례가 늘고 있습니다.",
	}, http.StatusCreated)
	upRaw := doJSON(http.MethodPost, "/api/sessions/"+sid+"/qa/"+qaItem.ID+"/upvote", map[string]any{
		"delta": 1,
	}, http.StatusOK)
	var voted domain.QaBoardItem
	if err := json.Unmarshal(upRaw, &voted); err != nil || voted.Upvotes != 1 {
		t.Fatalf("want the item with one vote, got %s (%v)", upRaw, err)
	}
	if len(voted.Contributions) != 1 || voted.Contributions[0].AuthorID != "audience" {
		t.Fatalf("a viewer signed as a panelist: %+v", voted.Contributions)
	}
	doJSON(http.MethodPost, "/api/sessions/"+sid+"/qa/"+qaItem.ID+"/answer", map[string]any{
		"speaker_id":         presets[0].Participants[0].ID,
		"elevated_synthesis": "보안 검증은 CI 단계 자동화와 예외 승인 체계를 결합해 운영해야 합니다.",
	}, http.StatusOK)

	// 6. Proceedings returns 404 JSON before session finalization
	procBefore := doJSON(http.MethodGet, "/api/sessions/"+sid+"/proceedings", nil, http.StatusNotFound)
	if !strings.Contains(string(procBefore), `"error"`) {
		t.Fatalf("expected error field in JSON proceedings: %s", string(procBefore))
	}

	// 7. Spin-off
	spinoffRaw := doJSON(http.MethodPost, "/api/sessions/"+sid+"/spinoff", map[string]any{
		"topic": "보안 자동화 후속 토론",
	}, http.StatusCreated)
	var spinoffSnap domain.SessionSnapshot
	if err := json.Unmarshal(spinoffRaw, &spinoffSnap); err != nil {
		t.Fatalf("unmarshal spinoff: %v", err)
	}
	if spinoffSnap.Session.ID == "" || spinoffSnap.Session.ID == sid {
		t.Fatalf("expected new spinoff session id, got %q", spinoffSnap.Session.ID)
	}

	// 8. MCP mount
	doJSON(http.MethodPost, "/mcp", map[string]any{"jsonrpc": "2.0"}, http.StatusOK)
	if !mcpCalled {
		t.Fatalf("expected /mcp handler to be invoked")
	}
}

func TestRouteInvalidBodiesTable(t *testing.T) {
	store, err := sqlite.Open(t.TempDir() + "/invalid.db")
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = store.Close() })

	hub := httpadapter.NewHub()
	orch := app.NewOrchestrator(store, mock.NewDriver(), app.DefaultChoreographyTranslator{}, hub)
	t.Cleanup(orch.StopAutoLoops)

	svc := app.NewServiceWithStore(store)
	svc.SetOrchestrator(orch)
	h := httpadapter.NewHandlerWithOptions(svc, fstest.MapFS{
		"index.html": {Data: []byte("<!doctype html>ok")},
	}, httpadapter.HandlerOptions{Hub: hub})

	cases := []struct {
		name       string
		method     string
		path       string
		body       string
		wantStatus int
		wantSubstr string
	}{
		{"list sessions ok", http.MethodGet, "/api/sessions", "", http.StatusOK, "[]"},
		{"list presets ok", http.MethodGet, "/api/presets", "", http.StatusOK, "[]"},
		{"create session invalid json", http.MethodPost, "/api/sessions", "{", http.StatusBadRequest, `"error"`},
		{"create session missing topic", http.MethodPost, "/api/sessions", `{}`, http.StatusBadRequest, "topic is required"},
		{"get snapshot missing", http.MethodGet, "/api/sessions/missing/snapshot", "", http.StatusNotFound, `"error"`},
		{"start missing", http.MethodPost, "/api/sessions/missing/start", "", http.StatusNotFound, `"error"`},
		{"step missing", http.MethodPost, "/api/sessions/missing/step", "", http.StatusNotFound, `"error"`},
		{"mode invalid json", http.MethodPost, "/api/sessions/missing/mode", "{", http.StatusBadRequest, `"error"`},
		{"intervene invalid json", http.MethodPost, "/api/sessions/missing/intervene", "{", http.StatusBadRequest, `"error"`},
		{"qa invalid json", http.MethodPost, "/api/sessions/missing/qa", "{", http.StatusBadRequest, `"error"`},
		{"qa missing prompt", http.MethodPost, "/api/sessions/missing/qa", `{}`, http.StatusBadRequest, "prompt is required"},
		{"qa contrib invalid json", http.MethodPost, "/api/sessions/missing/qa/q1/contributions", "{", http.StatusBadRequest, `"error"`},
		{"qa contrib missing body", http.MethodPost, "/api/sessions/missing/qa/q1/contributions", `{}`, http.StatusBadRequest, "body is required"},
		{"qa upvote invalid json", http.MethodPost, "/api/sessions/missing/qa/q1/upvote", "{", http.StatusBadRequest, `"error"`},
		{"qa merge invalid json", http.MethodPost, "/api/sessions/missing/qa/q1/merge", "{", http.StatusBadRequest, `"error"`},
		{"qa merge missing source", http.MethodPost, "/api/sessions/missing/qa/q1/merge", `{}`, http.StatusBadRequest, "source_qa_id is required"},
		{"qa defer missing", http.MethodPost, "/api/sessions/missing/qa/q1/defer", "", http.StatusNotFound, `"error"`},
		{"qa answer invalid json", http.MethodPost, "/api/sessions/missing/qa/q1/answer", "{", http.StatusBadRequest, `"error"`},
		{"proceedings missing", http.MethodGet, "/api/sessions/missing/proceedings", "", http.StatusNotFound, `"error"`},
		{"spinoff invalid json", http.MethodPost, "/api/sessions/missing/spinoff", "{", http.StatusBadRequest, `"error"`},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var rdr io.Reader
			if tc.body != "" {
				rdr = strings.NewReader(tc.body)
			}
			rec := httptest.NewRecorder()
			req := httptest.NewRequest(tc.method, tc.path, rdr)
			h.ServeHTTP(rec, req)
			if rec.Code != tc.wantStatus {
				t.Fatalf("%s %s: want %d, got %d (%s)", tc.method, tc.path, tc.wantStatus, rec.Code, rec.Body.String())
			}
			if tc.wantSubstr != "" && !strings.Contains(rec.Body.String(), tc.wantSubstr) {
				t.Fatalf("%s %s: want body containing %q, got %s", tc.method, tc.path, tc.wantSubstr, rec.Body.String())
			}
		})
	}
}
