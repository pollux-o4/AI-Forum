package mcp_test

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"time"

	"ai-forum/internal/adapters/mcp"
	"ai-forum/internal/domain"
)

type fakeFacade struct {
	sessions map[string]domain.SessionSnapshot
	qaItems  map[string][]domain.QaBoardItem
}

func newFakeFacade() *fakeFacade {
	return &fakeFacade{
		sessions: map[string]domain.SessionSnapshot{
			"sess-1": {
				Session: domain.ForumSession{
					ID:            "sess-1",
					SchemaVersion: domain.SchemaVersion,
					Topic:         "AI-Forum Architecture",
				},
			},
		},
		qaItems: map[string][]domain.QaBoardItem{
			"sess-1": {
				{
					ID:     "qa-1",
					Kind:   domain.QuestionDeeper,
					Prompt: "How should rate limits propagate?",
				},
			},
		},
	}
}

func (f *fakeFacade) JoinForum(_ context.Context, sessionID string, participant domain.Participant) (domain.SessionSnapshot, error) {
	snap := f.sessions[sessionID]
	snap.Session.ID = sessionID
	snap.Session.Participants = append(snap.Session.Participants, participant)
	f.sessions[sessionID] = snap
	return snap, nil
}

func (f *fakeFacade) GetStageContext(_ context.Context, sessionID, _ string) (domain.SessionSnapshot, error) {
	snap, ok := f.sessions[sessionID]
	if !ok {
		return domain.SessionSnapshot{}, domain.ErrNotFound
	}
	return snap, nil
}

func (f *fakeFacade) SubmitSpeech(_ context.Context, sessionID string, event domain.StageEvent) (domain.SessionSnapshot, error) {
	snap := f.sessions[sessionID]
	snap.Session.ID = sessionID
	snap.StageEvents = append(snap.StageEvents, event)
	f.sessions[sessionID] = snap
	return snap, nil
}

func (f *fakeFacade) SubmitIssueSummary(_ context.Context, summary domain.IssueSummary) error {
	snap := f.sessions[summary.SessionID]
	snap.Session.ID = summary.SessionID
	snap.IssueSummaries = append(snap.IssueSummaries, summary)
	f.sessions[summary.SessionID] = snap
	return nil
}

func (f *fakeFacade) ListQaBoard(_ context.Context, sessionID string) ([]domain.QaBoardItem, error) {
	return f.qaItems[sessionID], nil
}

func (f *fakeFacade) AnswerQaItem(_ context.Context, sessionID, qaItemID string, answer domain.HigherOrderAnswer) (domain.QaBoardItem, error) {
	items := f.qaItems[sessionID]
	for i := range items {
		if items[i].ID == qaItemID {
			items[i].Answer = &answer
			items[i].Status = domain.QaStatusAnswered
			f.qaItems[sessionID] = items
			return items[i], nil
		}
	}
	return domain.QaBoardItem{}, domain.ErrNotFound
}

type rpcResp struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Result  json.RawMessage `json:"result"`
	Error   *struct {
		Code    int            `json:"code"`
		Message string         `json:"message"`
		Data    map[string]any `json:"data"`
	} `json:"error"`
}

func postRPC(t *testing.T, url string, id int, method string, params any) rpcResp {
	t.Helper()
	body, err := json.Marshal(map[string]any{
		"jsonrpc": "2.0",
		"id":      id,
		"method":  method,
		"params":  params,
	})
	if err != nil {
		t.Fatalf("marshal request: %v", err)
	}
	res, err := http.Post(url, "application/json", bytes.NewReader(body))
	if err != nil {
		t.Fatalf("POST %s: %v", method, err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d", res.StatusCode)
	}
	var out rpcResp
	if err := json.NewDecoder(res.Body).Decode(&out); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	return out
}

func TestStreamableHTTPAllToolsAndReadiness(t *testing.T) {
	srv := mcp.NewServer(newFakeFacade())
	ts := httptest.NewServer(srv)
	defer ts.Close()

	// GET readiness check
	resp, err := http.Get(ts.URL)
	if err != nil {
		t.Fatalf("GET readiness: %v", err)
	}
	defer resp.Body.Close()
	var ready struct {
		Status          string   `json:"status"`
		ProtocolVersion string   `json:"protocolVersion"`
		Tools           []string `json:"tools"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&ready); err != nil {
		t.Fatalf("decode readiness: %v", err)
	}
	if ready.Status != "ready" || ready.ProtocolVersion != mcp.DefaultProtocolVersion {
		t.Fatalf("unexpected readiness: %+v", ready)
	}
	if len(ready.Tools) != 6 {
		t.Fatalf("expected 6 tools, got %d: %v", len(ready.Tools), ready.Tools)
	}

	// initialize
	initRes := postRPC(t, ts.URL, 1, "initialize", map[string]any{})
	if initRes.Error != nil {
		t.Fatalf("initialize error: %+v", initRes.Error)
	}

	// tools/list
	listRes := postRPC(t, ts.URL, 2, "tools/list", nil)
	if listRes.Error != nil {
		t.Fatalf("tools/list error: %+v", listRes.Error)
	}
	var listed struct {
		Tools []struct {
			Name string `json:"name"`
		} `json:"tools"`
	}
	if err := json.Unmarshal(listRes.Result, &listed); err != nil {
		t.Fatalf("unmarshal tools/list: %v", err)
	}
	wantTools := []string{
		"join_forum",
		"get_stage_context",
		"submit_speech",
		"submit_issue_summary",
		"list_qa_board",
		"answer_qa_item",
	}
	gotTools := make([]string, 0, len(listed.Tools))
	for _, tl := range listed.Tools {
		gotTools = append(gotTools, tl.Name)
	}
	for _, want := range wantTools {
		if !slices.Contains(gotTools, want) {
			t.Fatalf("missing tool %q in %v", want, gotTools)
		}
	}

	// tools/call for all 6 tools
	calls := []struct {
		name string
		args map[string]any
	}{
		{
			name: "join_forum",
			args: map[string]any{
				"session_id":  "sess-1",
				"participant": map[string]any{"id": "p-1", "name": "Panelist A"},
			},
		},
		{
			name: "get_stage_context",
			args: map[string]any{
				"session_id":     "sess-1",
				"participant_id": "p-1",
			},
		},
		{
			name: "submit_speech",
			args: map[string]any{
				"session_id": "sess-1",
				"event": map[string]any{
					"id":             "ev-1",
					"session_id":     "sess-1",
					"schema_version": domain.SchemaVersion,
					"seq":            1,
					"phase_id":       "phase-1",
					"stage":          "panel",
					"speaker_id":     "p-1",
					"speech_act":     "claim",
					"summary":        "Rate limit propagates as -32005",
					"body":           "Graceful backoff keeps agents responsive.",
					"timestamp":      time.Now().UTC().Format(time.RFC3339),
				},
			},
		},
		{
			name: "submit_issue_summary",
			args: map[string]any{
				"summary": map[string]any{
					"id":             "sum-1",
					"session_id":     "sess-1",
					"schema_version": domain.SchemaVersion,
					"speaker_id":     "p-1",
					"subtopic":       "backpressure",
					"summary":        "Token bucket handles burst traffic.",
					"created_at":     time.Now().UTC().Format(time.RFC3339),
				},
			},
		},
		{
			name: "list_qa_board",
			args: map[string]any{
				"session_id": "sess-1",
			},
		},
		{
			name: "answer_qa_item",
			args: map[string]any{
				"session_id": "sess-1",
				"qa_item_id": "qa-1",
				"answer": map[string]any{
					"speaker_id":         "p-1",
					"elevated_synthesis": "Return -32005 with retry_after_ms.",
				},
			},
		},
	}

	for i, c := range calls {
		res := postRPC(t, ts.URL, 10+i, "tools/call", map[string]any{
			"name":      c.name,
			"arguments": c.args,
		})
		if res.Error != nil {
			t.Fatalf("tools/call %s error: %+v", c.name, res.Error)
		}
	}
}

func TestStdioTransport(t *testing.T) {
	srv := mcp.NewServer(newFakeFacade())
	inR, inW := io.Pipe()
	outR, outW := io.Pipe()

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	done := make(chan error, 1)
	go func() {
		done <- srv.ServeStdio(ctx, inR, outW)
		_ = outW.Close()
	}()

	requests := []string{
		`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}`,
		`{"jsonrpc":"2.0","id":2,"method":"tools/list"}`,
		`{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"join_forum","arguments":{"session_id":"sess-1","participant":{"id":"p-2","name":"Panelist B"}}}}`,
		`{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"list_qa_board","arguments":{"session_id":"sess-1"}}}`,
	}

	go func() {
		for _, req := range requests {
			_, _ = io.WriteString(inW, req+"\n")
		}
		_ = inW.Close()
	}()

	scanner := bufio.NewScanner(outR)
	var responses []rpcResp
	for scanner.Scan() {
		var r rpcResp
		if err := json.Unmarshal(scanner.Bytes(), &r); err != nil {
			t.Fatalf("decode stdio response: %v", err)
		}
		responses = append(responses, r)
	}
	if err := <-done; err != nil {
		t.Fatalf("ServeStdio returned error: %v", err)
	}
	if len(responses) != len(requests) {
		t.Fatalf("expected %d responses, got %d", len(requests), len(responses))
	}
	for i, r := range responses {
		if r.Error != nil {
			t.Fatalf("response %d unexpected error: %+v", i, r.Error)
		}
	}
}

func TestRateLimitErrorResponse(t *testing.T) {
	rl := mcp.NewRateLimiter(0.1, 1)
	srv := mcp.NewServer(newFakeFacade(), mcp.WithRateLimiter(rl))
	ts := httptest.NewServer(srv)
	defer ts.Close()

	first := postRPC(t, ts.URL, 1, "tools/call", map[string]any{
		"name":      "list_qa_board",
		"arguments": map[string]any{"session_id": "sess-1"},
	})
	if first.Error != nil {
		t.Fatalf("first call should succeed, got: %+v", first.Error)
	}

	second := postRPC(t, ts.URL, 2, "tools/call", map[string]any{
		"name":      "list_qa_board",
		"arguments": map[string]any{"session_id": "sess-1"},
	})
	if second.Error == nil {
		t.Fatalf("second call should be rate limited")
	}
	if second.Error.Code != mcp.ErrCodeRateLimited {
		t.Fatalf("expected code %d, got %d", mcp.ErrCodeRateLimited, second.Error.Code)
	}
	if _, ok := second.Error.Data["retry_after_ms"]; !ok {
		t.Fatalf("expected retry_after_ms in error data, got %+v", second.Error.Data)
	}
}

func TestToolsListAndInvalidCallsTable(t *testing.T) {
	srv := mcp.NewServer(newFakeFacade())
	ts := httptest.NewServer(srv)
	defer ts.Close()

	// Pin exact tools/list contract (name, description, required fields, property types).
	listRes := postRPC(t, ts.URL, 1, "tools/list", nil)
	if listRes.Error != nil {
		t.Fatalf("tools/list error: %+v", listRes.Error)
	}
	var listed struct {
		Tools []struct {
			Name        string `json:"name"`
			Description string `json:"description"`
			InputSchema struct {
				Type       string                       `json:"type"`
				Required   []string                     `json:"required"`
				Properties map[string]map[string]string `json:"properties"`
			} `json:"inputSchema"`
		} `json:"tools"`
	}
	if err := json.Unmarshal(listRes.Result, &listed); err != nil {
		t.Fatalf("unmarshal tools/list: %v", err)
	}
	want := []struct {
		name     string
		desc     string
		required []string
		props    map[string]string
	}{
		{"join_forum", "Register a participant agent in a forum session and return the updated snapshot.", []string{"session_id", "participant"}, map[string]string{"session_id": "string", "participant": "object"}},
		{"get_stage_context", "Retrieve the current stage context and snapshot for a participant.", []string{"session_id", "participant_id"}, map[string]string{"session_id": "string", "participant_id": "string"}},
		{"submit_speech", "Append a StageEvent speech turn to a forum session.", []string{"session_id", "event"}, map[string]string{"session_id": "string", "event": "object"}},
		{"submit_issue_summary", "Submit a compressed IssueSummary handoff for a presentation.", []string{"summary"}, map[string]string{"summary": "object"}},
		{"list_qa_board", "List prioritized Q&A board items for a forum session.", []string{"session_id"}, map[string]string{"session_id": "string"}},
		{"answer_qa_item", "Attach a HigherOrderAnswer to a Q&A board item.", []string{"session_id", "qa_item_id", "answer"}, map[string]string{"session_id": "string", "qa_item_id": "string", "answer": "object"}},
	}
	if len(listed.Tools) != len(want) {
		t.Fatalf("tools count: got %d, want %d", len(listed.Tools), len(want))
	}
	for i, w := range want {
		got := listed.Tools[i]
		if got.Name != w.name || got.Description != w.desc || got.InputSchema.Type != "object" || !slices.Equal(got.InputSchema.Required, w.required) {
			t.Fatalf("tool[%d] mismatch: got %+v, want %+v", i, got, w)
		}
		for k, typ := range w.props {
			if got.InputSchema.Properties[k]["type"] != typ {
				t.Fatalf("tool %s prop %s type: got %q, want %q", w.name, k, got.InputSchema.Properties[k]["type"], typ)
			}
		}
	}

	// Pin invalid params responses.
	cases := []struct {
		name     string
		params   map[string]any
		wantCode int
	}{
		{"unknown tool", map[string]any{"name": "no_such_tool", "arguments": map[string]any{}}, mcp.ErrCodeInvalidParams},
		{"join_forum missing session_id", map[string]any{"name": "join_forum", "arguments": map[string]any{}}, mcp.ErrCodeInvalidParams},
		{"get_stage_context missing ids", map[string]any{"name": "get_stage_context", "arguments": map[string]any{"session_id": "s"}}, mcp.ErrCodeInvalidParams},
		{"submit_speech missing session_id", map[string]any{"name": "submit_speech", "arguments": map[string]any{}}, mcp.ErrCodeInvalidParams},
		{"list_qa_board missing session_id", map[string]any{"name": "list_qa_board", "arguments": map[string]any{}}, mcp.ErrCodeInvalidParams},
		{"answer_qa_item missing ids", map[string]any{"name": "answer_qa_item", "arguments": map[string]any{"session_id": "s"}}, mcp.ErrCodeInvalidParams},
	}
	for i, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			res := postRPC(t, ts.URL, 100+i, "tools/call", tc.params)
			if res.Error == nil || res.Error.Code != tc.wantCode {
				t.Fatalf("want error code %d, got %+v", tc.wantCode, res.Error)
			}
		})
	}
}

func TestMCPPostBodyLimit413(t *testing.T) {
	srv := mcp.NewServer(newFakeFacade())
	ts := httptest.NewServer(srv)
	defer ts.Close()

	oversized := `{"jsonrpc":"2.0","id":1,"method":"ping","params":{"pad":"` + string(bytes.Repeat([]byte("a"), (1<<20)+16)) + `"}}`
	resp, err := http.Post(ts.URL, "application/json", bytes.NewBufferString(oversized))
	if err != nil {
		t.Fatalf("POST oversized: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusRequestEntityTooLarge {
		t.Fatalf("expected 413, got %d", resp.StatusCode)
	}
}
