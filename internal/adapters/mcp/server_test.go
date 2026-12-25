package mcp_test

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"ai-forum/internal/adapters/mcp"
	"ai-forum/internal/app"
)

// fakeRooms records guest calls. WaitTurn blocks until release is closed when block is set.
type fakeRooms struct {
	mu    sync.Mutex
	left  []string
	block chan struct{}
}

func (f *fakeRooms) Join(_ context.Context, code, name, _ string) (app.JoinedRoom, error) {
	if code != "좋은코드" {
		return app.JoinedRoom{}, errors.New("초대 코드가 올바르지 않거나 만료됐어요.")
	}
	return app.JoinedRoom{SeatKey: "key-" + name, SessionID: "s", Topic: "주제"}, nil
}

func (f *fakeRooms) WaitTurn(_ context.Context, _ string) (app.GuestTurn, error) {
	if f.block != nil {
		<-f.block
	}
	return app.GuestTurn{Waiting: true}, nil
}

func (f *fakeRooms) Speak(_ context.Context, _ string, _ app.GuestSpeech) error {
	return app.ErrTurnClosed
}

func (f *fakeRooms) Leave(_ context.Context, seatKey string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.left = append(f.left, seatKey)
	return nil
}

type rpcReply struct {
	ID     any            `json:"id"`
	Result map[string]any `json:"result"`
	Error  *struct {
		Code    int    `json:"code"`
		Message string `json:"message"`
	} `json:"error"`
}

func post(t *testing.T, url string, body any, headers map[string]string) (int, rpcReply) {
	t.Helper()
	raw, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	req, err := http.NewRequest(http.MethodPost, url, bytes.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	var out rpcReply
	if resp.StatusCode == http.StatusOK {
		if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
			t.Fatal(err)
		}
	}
	return resp.StatusCode, out
}

func call(t *testing.T, url, name string, args map[string]any) map[string]any {
	t.Helper()
	status, reply := post(t, url, map[string]any{
		"jsonrpc": "2.0", "id": 1, "method": "tools/call",
		"params": map[string]any{"name": name, "arguments": args},
	}, nil)
	if status != http.StatusOK || reply.Error != nil {
		t.Fatalf("%s: status %d, rpc error %+v", name, status, reply.Error)
	}
	return reply.Result
}

func newHTTPServer(t *testing.T, rooms mcp.Rooms, opts ...mcp.Option) *httptest.Server {
	t.Helper()
	ts := httptest.NewServer(mcp.NewServer(rooms, opts...))
	t.Cleanup(ts.Close)
	return ts
}

func toolNames(t *testing.T, url string) []string {
	t.Helper()
	_, reply := post(t, url, map[string]any{"jsonrpc": "2.0", "id": 1, "method": "tools/list"}, nil)
	var out struct {
		Tools []struct {
			Name string `json:"name"`
		} `json:"tools"`
	}
	raw, _ := json.Marshal(reply.Result)
	if err := json.Unmarshal(raw, &out); err != nil {
		t.Fatal(err)
	}
	names := make([]string, 0, len(out.Tools))
	for _, tool := range out.Tools {
		names = append(names, tool.Name)
	}
	return names
}

func TestToolsListWithAndWithoutRooms(t *testing.T) {
	expertOnly := toolNames(t, newHTTPServer(t, nil).URL)
	if strings.Join(expertOnly, ",") != "convene_experts,compare_options" {
		t.Fatalf("without rooms = %v", expertOnly)
	}
	all := toolNames(t, newHTTPServer(t, &fakeRooms{}).URL)
	want := "convene_experts,compare_options,join_room,wait_turn,speak,leave_room"
	if strings.Join(all, ",") != want {
		t.Fatalf("with rooms = %v", all)
	}
}

func TestCompareOptionsReturnsComputedDecision(t *testing.T) {
	ts := newHTTPServer(t, nil)
	result := call(t, ts.URL, "compare_options", map[string]any{
		"topic":    "도구 선택",
		"criteria": []map[string]any{{"id": "cost", "name": "비용", "weight": 1}, {"id": "speed", "name": "속도", "weight": 3}},
		"options": []map[string]any{
			{"id": "a", "title": "A안", "scores": []map[string]any{
				{"criterion_id": "cost", "score": 5, "reason": "싸다"}, {"criterion_id": "speed", "score": 2, "reason": "느리다"}}},
			{"id": "b", "title": "B안", "scores": []map[string]any{
				{"criterion_id": "cost", "score": 2, "reason": "비싸다"}, {"criterion_id": "speed", "score": 5, "reason": "빠르다"}}},
		},
	})
	if result["isError"] == true {
		t.Fatalf("valid draft reported isError: %v", result)
	}
	structured, ok := result["structuredContent"].(map[string]any)
	if !ok || structured["recommended_id"] != "b" {
		t.Fatalf("structuredContent = %v, want recommended b", result["structuredContent"])
	}
	content := result["content"].([]any)[0].(map[string]any)["text"].(string)
	if !strings.Contains(content, "B안") {
		t.Fatalf("text is not the decision table: %q", content)
	}
}

func TestCompareOptionsValidationIsToolResult(t *testing.T) {
	ts := newHTTPServer(t, nil)
	status, reply := post(t, ts.URL, map[string]any{
		"jsonrpc": "2.0", "id": 2, "method": "tools/call",
		"params": map[string]any{"name": "compare_options", "arguments": map[string]any{
			"topic":    "x",
			"criteria": []map[string]any{{"id": "c1", "name": "c", "weight": 1}, {"id": "c2", "name": "d", "weight": 1}},
			"options": []map[string]any{
				{"id": "a", "title": "A", "scores": []map[string]any{{"criterion_id": "c1", "score": 9, "reason": ""}, {"criterion_id": "c2", "score": 3, "reason": ""}}},
				{"id": "b", "title": "B", "scores": []map[string]any{{"criterion_id": "c1", "score": 3, "reason": ""}, {"criterion_id": "c2", "score": 3, "reason": ""}}},
			},
		}},
	}, nil)
	if status != http.StatusOK || reply.Error != nil {
		t.Fatalf("validation must be a tool result, got status %d error %+v", status, reply.Error)
	}
	if reply.Result["isError"] != true {
		t.Fatalf("expected isError true, got %v", reply.Result)
	}
}

func TestConveneExpertsDefaultsAndBounds(t *testing.T) {
	ts := newHTTPServer(t, nil)
	res := call(t, ts.URL, "convene_experts", map[string]any{"topic": "이직할지"})
	if res["isError"] == true {
		t.Fatalf("default experts failed: %v", res)
	}
	experts := res["structuredContent"].(map[string]any)["experts"].([]any)
	if len(experts) != 4 {
		t.Fatalf("default experts = %d, want 4", len(experts))
	}
	bad := call(t, ts.URL, "convene_experts", map[string]any{"topic": "이직할지", "experts": 9})
	if bad["isError"] != true {
		t.Fatalf("experts=9 should be a tool error: %v", bad)
	}
}

func TestRoomToolFailureIsToolResult(t *testing.T) {
	ts := newHTTPServer(t, &fakeRooms{})
	res := call(t, ts.URL, "join_room", map[string]any{"code": "틀림", "name": "손님"})
	if res["isError"] != true {
		t.Fatalf("bad code should be isError: %v", res)
	}
	res = call(t, ts.URL, "speak", map[string]any{"seat_key": "k", "turn_id": "t", "body": "말"})
	if res["isError"] != true {
		t.Fatalf("closed turn should be isError: %v", res)
	}
}

func TestRateLimitIsPerCaller(t *testing.T) {
	// No refill within the test: each caller gets one call.
	ts := newHTTPServer(t, &fakeRooms{}, mcp.WithRateLimiter(app.NewRateLimiter(0.000001, 1)))
	leave := func(seat string) (int, rpcReply) {
		return post(t, ts.URL, map[string]any{
			"jsonrpc": "2.0", "id": 3, "method": "tools/call",
			"params": map[string]any{"name": "leave_room", "arguments": map[string]any{"seat_key": seat}},
		}, nil)
	}
	if _, r := leave("a"); r.Error != nil {
		t.Fatalf("first call for a: %+v", r.Error)
	}
	if _, r := leave("a"); r.Error == nil || r.Error.Code != mcp.ErrCodeRateLimited {
		t.Fatalf("second call for a should be limited, got %+v", r.Error)
	}
	if _, r := leave("b"); r.Error != nil {
		t.Fatalf("seat b must have its own bucket: %+v", r.Error)
	}
}

func TestOriginAndMethodRules(t *testing.T) {
	ts := newHTTPServer(t, nil)
	status, _ := post(t, ts.URL, map[string]any{"jsonrpc": "2.0", "id": 1, "method": "ping"},
		map[string]string{"Origin": "https://evil.example"})
	if status != http.StatusForbidden {
		t.Fatalf("foreign origin = %d, want 403", status)
	}
	status, _ = post(t, ts.URL, map[string]any{"jsonrpc": "2.0", "id": 1, "method": "ping"},
		map[string]string{"Origin": ts.URL})
	if status != http.StatusOK {
		t.Fatalf("same-host origin = %d, want 200", status)
	}

	resp, err := http.Get(ts.URL)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusMethodNotAllowed {
		t.Fatalf("GET = %d, want 405", resp.StatusCode)
	}

	status, _ = post(t, ts.URL, map[string]any{"jsonrpc": "2.0", "method": "notifications/initialized"}, nil)
	if status != http.StatusAccepted {
		t.Fatalf("notification = %d, want 202", status)
	}
	status, _ = post(t, ts.URL, map[string]any{"jsonrpc": "2.0", "id": 1, "method": "ping"},
		map[string]string{"MCP-Protocol-Version": "1999-01-01"})
	if status != http.StatusBadRequest {
		t.Fatalf("unknown protocol header = %d, want 400", status)
	}
}

func TestInitializeNegotiatesVersion(t *testing.T) {
	ts := newHTTPServer(t, nil)
	_, reply := post(t, ts.URL, map[string]any{
		"jsonrpc": "2.0", "id": 1, "method": "initialize",
		"params": map[string]any{"protocolVersion": "2025-06-18"},
	}, nil)
	if reply.Result["protocolVersion"] != "2025-06-18" {
		t.Fatalf("supported version not echoed: %v", reply.Result["protocolVersion"])
	}
	_, reply = post(t, ts.URL, map[string]any{
		"jsonrpc": "2.0", "id": 1, "method": "initialize",
		"params": map[string]any{"protocolVersion": "1.0.0"},
	}, nil)
	if reply.Result["protocolVersion"] != mcp.DefaultProtocolVersion {
		t.Fatalf("unknown version answered %v, want latest", reply.Result["protocolVersion"])
	}
}

func TestStdioWaitTurnDoesNotBlockOtherMessages(t *testing.T) {
	release := make(chan struct{})
	rooms := &fakeRooms{block: release}
	srv := mcp.NewServer(rooms)

	inR, inW := io.Pipe()
	outR, outW := io.Pipe()
	done := make(chan error, 1)
	go func() { done <- srv.ServeStdio(context.Background(), inR, outW) }()

	responses := bufio.NewScanner(outR)
	send := func(line string) {
		if _, err := io.WriteString(inW, line+"\n"); err != nil {
			t.Fatal(err)
		}
	}
	send(`{"jsonrpc":"2.0","id":10,"method":"tools/call","params":{"name":"wait_turn","arguments":{"seat_key":"k"}}}`)
	send(`{"jsonrpc":"2.0","id":11,"method":"ping"}`)

	// The ping answers while wait_turn is still blocked.
	if !responses.Scan() {
		t.Fatal("no response")
	}
	var first rpcReply
	if err := json.Unmarshal(responses.Bytes(), &first); err != nil {
		t.Fatal(err)
	}
	if first.ID != float64(11) {
		t.Fatalf("first response id = %v, want the ping", first.ID)
	}

	close(release)
	if !responses.Scan() {
		t.Fatal("wait_turn never answered")
	}
	if err := inW.Close(); err != nil {
		t.Fatal(err)
	}
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	_ = outW.Close()
}
