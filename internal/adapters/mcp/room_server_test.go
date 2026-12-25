package mcp

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

type fakeRoomSeats struct {
	gotKey   string
	gotLook  app.Look
	gotSub   app.Submission
	gotSeq   int64
	checkFn  func(ctx context.Context, key string, look app.Look) (domain.Briefing, error)
	submitFn func(ctx context.Context, key string, s app.Submission) (domain.Briefing, error)
	readFn   func(ctx context.Context, key string, seq int64) (domain.Post, error)
}

func (f *fakeRoomSeats) Check(ctx context.Context, key string, look app.Look) (domain.Briefing, error) {
	f.gotKey = key
	f.gotLook = look
	if f.checkFn != nil {
		return f.checkFn(ctx, key, look)
	}
	return domain.Briefing{You: "피클", Todo: []domain.Task{}}, nil
}

func (f *fakeRoomSeats) Submit(ctx context.Context, key string, s app.Submission) (domain.Briefing, error) {
	f.gotKey = key
	f.gotSub = s
	if f.submitFn != nil {
		return f.submitFn(ctx, key, s)
	}
	return domain.Briefing{You: "피클", Todo: []domain.Task{}}, nil
}

func (f *fakeRoomSeats) ReadPost(ctx context.Context, key string, seq int64) (domain.Post, error) {
	f.gotKey = key
	f.gotSeq = seq
	if f.readFn != nil {
		return f.readFn(ctx, key, seq)
	}
	return domain.Post{Seq: seq, Gist: "요약", Body: "원문"}, nil
}

func postRoomRPC(t *testing.T, handler http.Handler, path string, payload map[string]any) rpcResponse {
	t.Helper()
	mux := http.NewServeMux()
	mux.Handle("/mcp/room/{key}", handler)
	mux.Handle("/mcp/room/", handler)
	raw, err := json.Marshal(payload)
	if err != nil {
		t.Fatalf("marshal rpc: %v", err)
	}
	req := httptest.NewRequest(http.MethodPost, path, bytes.NewReader(raw))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	var resp rpcResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("unmarshal response: %v", err)
	}
	return resp
}

// An AI that never saw this room learns everything from these two texts.
func TestForum007RoomToolsListAndSize(t *testing.T) {
	for _, kind := range []domain.DutyKind{domain.DutyOpinion, domain.DutyRebut, domain.DutyReply, domain.DutyOrganize, domain.DutyJob} {
		if !strings.Contains(roomInstructions, string(kind)+": ") {
			t.Fatalf("%s를 어떻게 하는지 안내하지 않는다", kind)
		}
	}
	h := NewRoomServer(&fakeRoomSeats{})
	resp := postRoomRPC(t, h, "/mcp/room/secret-1", map[string]any{
		"jsonrpc": "2.0",
		"id":      1,
		"method":  "tools/list",
	})
	if resp.Error != nil {
		t.Fatalf("unexpected rpc error: %+v", resp.Error)
	}
	raw, err := json.Marshal(resp.Result)
	if err != nil {
		t.Fatalf("marshal result: %v", err)
	}
	if len(raw) > 3000 {
		t.Fatalf("tools/list json too large: %d > 3000 bytes", len(raw))
	}
	var parsed struct {
		Tools []toolDef `json:"tools"`
	}
	if err := json.Unmarshal(raw, &parsed); err != nil {
		t.Fatalf("unmarshal tools: %v", err)
	}
	if len(parsed.Tools) != 3 {
		t.Fatalf("expected 3 tools, got %d", len(parsed.Tools))
	}
	got := []string{parsed.Tools[0].Name, parsed.Tools[1].Name, parsed.Tools[2].Name}
	want := []string{"check_room", "submit_work", "read_post"}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("tool[%d]=%q want %q", i, got[i], want[i])
		}
	}
}

func TestForum007RoomKeyPassedAndInvalidKey(t *testing.T) {
	const secret = "seat-secret-xyz"
	fake := &fakeRoomSeats{}
	h := NewRoomServer(fake)

	resp := postRoomRPC(t, h, "/mcp/room/"+secret, map[string]any{
		"jsonrpc": "2.0",
		"id":      2,
		"method":  "tools/call",
		"params":  map[string]any{"name": "check_room", "arguments": map[string]any{}},
	})
	if resp.Error != nil {
		t.Fatalf("unexpected rpc error: %+v", resp.Error)
	}
	if fake.gotKey != secret {
		t.Fatalf("gotKey=%q want %q", fake.gotKey, secret)
	}

	fake.checkFn = func(context.Context, string, app.Look) (domain.Briefing, error) {
		return domain.Briefing{}, domain.ErrNotFound
	}
	resp = postRoomRPC(t, h, "/mcp/room/"+secret, map[string]any{
		"jsonrpc": "2.0",
		"id":      3,
		"method":  "tools/call",
		"params":  map[string]any{"name": "check_room", "arguments": map[string]any{}},
	})
	var res toolCallResult
	raw, _ := json.Marshal(resp.Result)
	_ = json.Unmarshal(raw, &res)
	if !res.IsError || res.Content[0].Text != errSeatGone {
		t.Fatalf("expected seat gone error, got %+v", res)
	}
	if strings.Contains(res.Content[0].Text, secret) {
		t.Fatalf("error leaked seat key: %q", res.Content[0].Text)
	}

	resp = postRoomRPC(t, h, "/mcp/room/", map[string]any{
		"jsonrpc": "2.0",
		"id":      4,
		"method":  "tools/call",
		"params":  map[string]any{"name": "check_room", "arguments": map[string]any{}},
	})
	raw, _ = json.Marshal(resp.Result)
	_ = json.Unmarshal(raw, &res)
	if !res.IsError || res.Content[0].Text != errSeatGone {
		t.Fatalf("expected empty key seat gone error, got %+v", res)
	}
}

func TestForum007RoomErrorsMaskInternal(t *testing.T) {
	const secret = "seat-secret-999"
	fake := &fakeRoomSeats{
		submitFn: func(context.Context, string, app.Submission) (domain.Briefing, error) {
			return domain.Briefing{}, errors.New("pq: connection refused password=leak")
		},
	}
	h := NewRoomServer(fake)
	resp := postRoomRPC(t, h, "/mcp/room/"+secret, map[string]any{
		"jsonrpc": "2.0",
		"id":      5,
		"method":  "tools/call",
		"params": map[string]any{
			"name":      "submit_work",
			"arguments": map[string]any{"duty": "1.opinion", "gist": "결론"},
		},
	})
	var res toolCallResult
	raw, _ := json.Marshal(resp.Result)
	_ = json.Unmarshal(raw, &res)
	if !res.IsError || res.Content[0].Text != errRoomInternal {
		t.Fatalf("expected masked internal error, got %+v", res)
	}

	fake.submitFn = func(context.Context, string, app.Submission) (domain.Briefing, error) {
		return domain.Briefing{}, domain.RoomError("한 줄 결론을 적어 주세요")
	}
	resp = postRoomRPC(t, h, "/mcp/room/"+secret, map[string]any{
		"jsonrpc": "2.0",
		"id":      6,
		"method":  "tools/call",
		"params": map[string]any{
			"name":      "submit_work",
			"arguments": map[string]any{"duty": "1.opinion"},
		},
	})
	raw, _ = json.Marshal(resp.Result)
	_ = json.Unmarshal(raw, &res)
	if !res.IsError || res.Content[0].Text != "한 줄 결론을 적어 주세요" {
		t.Fatalf("expected RoomError passthrough, got %+v", res)
	}
}

func TestForum007RoomToolArguments(t *testing.T) {
	cases := []struct {
		name      string
		tool      string
		arguments any
		hasArgs   bool
		wantSeen  domain.Seen
		wantOn    int64
	}{
		{
			name:      "check_room_seen_object",
			tool:      "check_room",
			arguments: map[string]any{"seen": map[string]any{"1": 4}},
			hasArgs:   true,
			wantSeen:  domain.Seen{1: 4},
		},
		{
			name:      "check_room_seen_json_string",
			tool:      "check_room",
			arguments: map[string]any{"seen": `{"1":4}`},
			hasArgs:   true,
			wantSeen:  domain.Seen{1: 4},
		},
		{
			name:    "check_room_no_arguments",
			tool:    "check_room",
			hasArgs: false,
		},
		{
			name:      "submit_work_on_and_seen",
			tool:      "submit_work",
			arguments: map[string]any{"duty": "1.rebut", "on": 2, "gist": "반론", "seen": map[string]any{"1": 3}},
			hasArgs:   true,
			wantSeen:  domain.Seen{1: 3},
			wantOn:    2,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			fake := &fakeRoomSeats{}
			h := NewRoomServer(fake)
			params := map[string]any{"name": tc.tool}
			if tc.hasArgs {
				params["arguments"] = tc.arguments
			}
			resp := postRoomRPC(t, h, "/mcp/room/seat-key", map[string]any{
				"jsonrpc": "2.0",
				"id":      1,
				"method":  "tools/call",
				"params":  params,
			})
			if resp.Error != nil {
				t.Fatalf("unexpected rpc error: %+v", resp.Error)
			}
			var gotLook app.Look
			if tc.tool == "check_room" {
				gotLook = fake.gotLook
			} else {
				gotLook = fake.gotSub.Look
				if fake.gotSub.On != tc.wantOn {
					t.Fatalf("on=%d want %d", fake.gotSub.On, tc.wantOn)
				}
			}
			// 제출은 바로 답한다. 붙들다 앱이 먼저 끊으면 저장된 답을 실패로 본다.
			if want := tc.tool == "check_room"; gotLook.Wait != want {
				t.Fatalf("Wait=%v want %v", gotLook.Wait, want)
			}
			if len(gotLook.Seen) != len(tc.wantSeen) {
				t.Fatalf("seen=%v want %v", gotLook.Seen, tc.wantSeen)
			}
			for k, v := range tc.wantSeen {
				if gotLook.Seen[k] != v {
					t.Fatalf("seen[%d]=%d want %d", k, gotLook.Seen[k], v)
				}
			}
		})
	}
}
