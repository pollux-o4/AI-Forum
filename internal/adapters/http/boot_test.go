package httpadapter_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"testing"
)

func TestBootMatchesIndividualEndpoints(t *testing.T) {
	srv := newAccountServer(t, fakeBilling{}, nil)
	client := visitor(t)

	// 먼저 계정을 열고 세션을 하나 만들어 네 경로 모두 데이터가 있도록 맞춘다.
	if res := srv.do(t, client, http.MethodGet, "/api/account", nil, nil); res.status != http.StatusOK {
		t.Fatalf("GET /api/account status=%d body=%s", res.status, res.body)
	}
	created := srv.do(t, client, http.MethodPost, "/api/sessions", map[string]any{
		"topic": "boot parity check",
	}, nil)
	if created.status != http.StatusCreated {
		t.Fatalf("POST /api/sessions status=%d body=%s", created.status, created.body)
	}
	var createdSnap struct {
		Session struct {
			ID string `json:"id"`
		} `json:"session"`
	}
	if err := json.Unmarshal(created.body, &createdSnap); err != nil {
		t.Fatalf("unmarshal session: %v", err)
	}
	sessionID := createdSnap.Session.ID

	want := map[string]json.RawMessage{
		"account":  mustGetRaw(t, srv, client, "/api/account"),
		"sessions": mustGetRaw(t, srv, client, "/api/sessions"),
		"snapshot": mustGetRaw(t, srv, client, "/api/sessions/"+sessionID+"/snapshot"),
	}

	for _, path := range []string{"/api/boot?session=" + sessionID, "/api/boot"} {
		res := srv.do(t, client, http.MethodGet, path, nil, nil)
		if res.status != http.StatusOK {
			t.Fatalf("GET %s status=%d body=%s", path, res.status, res.body)
		}
		if cc := res.header.Get("Cache-Control"); cc != "no-store" {
			t.Fatalf("GET %s Cache-Control=%q, want no-store", path, cc)
		}
		var got map[string]json.RawMessage
		if err := json.Unmarshal(res.body, &got); err != nil {
			t.Fatalf("unmarshal boot %s: %v", path, err)
		}
		if len(got) != len(want) {
			t.Fatalf("GET %s keys=%d, want %d: %s", path, len(got), len(want), res.body)
		}
		for k, w := range want {
			if !bytes.Equal(compactJSON(t, got[k]), compactJSON(t, w)) {
				t.Fatalf("GET %s field %q mismatch:\n got=%s\nwant=%s", path, k, got[k], w)
			}
		}
	}
}

func TestBootMissingForum(t *testing.T) {
	srv := newAccountServer(t, nil, nil)
	missing := srv.do(t, visitor(t), http.MethodGet, "/api/boot?session=does-not-exist", nil, nil)
	if missing.status != http.StatusOK || !bytes.Contains(missing.body, []byte(`"snapshot":null`)) {
		t.Fatalf("missing forum: want 200 with a null snapshot, got %d %s", missing.status, missing.body)
	}
}

// FORUM-006, FORUM-010, PERF-001. 어느 화면으로 처음 오든 응답 하나가 계정을 열고, 브라우저에 남지 않는다.
func TestForum010EveryScreenOpensWithOneAnswer(t *testing.T) {
	srv := newAccountServer(t, nil, nil)
	for path, empty := range map[string]string{
		"/api/home":       `"spaces":[]`,
		"/api/boot":       `"sessions":[]`,
		"/api/rooms/boot": `"rooms":[],"starters":[]`,
	} {
		first := srv.do(t, visitor(t), http.MethodGet, path, nil, nil)
		if first.status != http.StatusOK || first.header.Get("Cache-Control") != "no-store" || cookieValue(first.header) == "" {
			t.Errorf("%s: want 200, no-store and a key, got %d %v", path, first.status, first.header)
		}
		if !bytes.Contains(first.body, []byte(`"allowance"`)) || !bytes.Contains(first.body, []byte(empty)) {
			t.Errorf("%s: want the account and %s, got %s", path, empty, first.body)
		}
	}
}

func mustGetRaw(t *testing.T, srv accountServer, c *http.Client, path string) json.RawMessage {
	t.Helper()
	res := srv.do(t, c, http.MethodGet, path, nil, nil)
	if res.status != http.StatusOK {
		t.Fatalf("GET %s status=%d body=%s", path, res.status, res.body)
	}
	return bytes.TrimSpace(res.body)
}

func compactJSON(t *testing.T, raw json.RawMessage) []byte {
	t.Helper()
	var buf bytes.Buffer
	if err := json.Compact(&buf, raw); err != nil {
		t.Fatalf("compact json %q: %v", raw, err)
	}
	return buf.Bytes()
}
