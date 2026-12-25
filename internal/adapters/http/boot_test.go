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
		"presets":  mustGetRaw(t, srv, client, "/api/presets"),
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

func TestBootNewVisitorAndMissingForum(t *testing.T) {
	srv := newAccountServer(t, fakeBilling{}, nil)
	client := visitor(t)

	res := srv.do(t, client, http.MethodGet, "/api/boot", nil, nil)
	if res.status != http.StatusOK {
		t.Fatalf("first GET /api/boot status=%d body=%s", res.status, res.body)
	}
	if cc := res.header.Get("Cache-Control"); cc != "no-store" {
		t.Fatalf("Cache-Control=%q, want no-store", cc)
	}
	if setCookie := res.header.Get("Set-Cookie"); setCookie == "" {
		t.Fatalf("expected account cookie on first GET /api/boot")
	}
	var first map[string]json.RawMessage
	if err := json.Unmarshal(res.body, &first); err != nil {
		t.Fatalf("unmarshal first boot: %v", err)
	}
	if string(bytes.TrimSpace(first["snapshot"])) != "null" {
		t.Fatalf("expected null snapshot with no sessions, got %s", first["snapshot"])
	}
	if string(bytes.TrimSpace(first["account"])) == "null" {
		t.Fatalf("expected opened account, got null")
	}

	missing := srv.do(t, client, http.MethodGet, "/api/boot?session=does-not-exist", nil, nil)
	if missing.status != http.StatusOK {
		t.Fatalf("missing session GET /api/boot status=%d body=%s", missing.status, missing.body)
	}
	var second map[string]json.RawMessage
	if err := json.Unmarshal(missing.body, &second); err != nil {
		t.Fatalf("unmarshal missing boot: %v", err)
	}
	if string(bytes.TrimSpace(second["snapshot"])) != "null" {
		t.Fatalf("expected null snapshot for missing session, got %s", second["snapshot"])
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
