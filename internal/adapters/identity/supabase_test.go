package identity_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"ai-forum/internal/adapters/identity"
)

func mapEnv(m map[string]string) func(string) string {
	return func(k string) string { return m[k] }
}

func TestForum009FromEnvValidation(t *testing.T) {
	t.Parallel()

	p, err := identity.FromEnv(mapEnv(map[string]string{}))
	if err != nil || p != nil {
		t.Fatalf("empty env: want (nil, nil), got (%v, %v)", p, err)
	}
	if _, err := identity.FromEnv(mapEnv(map[string]string{"AIFORUM_SUPABASE_URL": "https://example.supabase.co"})); err == nil {
		t.Fatal("missing key must fail")
	}
	if _, err := identity.FromEnv(mapEnv(map[string]string{"AIFORUM_SUPABASE_URL": "http://example.com", "AIFORUM_SUPABASE_KEY": "anon"})); err == nil {
		t.Fatal("non-local http url must fail")
	}
	if _, err := identity.FromEnv(mapEnv(map[string]string{
		"AIFORUM_SUPABASE_URL": "http://127.0.0.1:54321",
		"AIFORUM_SUPABASE_KEY": "anon",
		"AIFORUM_SIGNIN":       "github",
	})); err == nil {
		t.Fatal("unsupported provider must fail")
	}
	p, err = identity.FromEnv(mapEnv(map[string]string{
		"AIFORUM_SUPABASE_URL": "http://localhost:54321/",
		"AIFORUM_SUPABASE_KEY": "anon",
	}))
	if err != nil || p == nil {
		t.Fatalf("localhost http env: want provider, got (%v, %v)", p, err)
	}
	if got := strings.Join(p.Methods(), ","); got != "kakao,google" {
		t.Fatalf("default methods: want kakao,google, got %q", got)
	}
	google, err := p.StartURL("google", "http://localhost/cb", "chal")
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(google, "scope=") || strings.Contains(google, "scopes=") {
		t.Fatal("Google must use its default scopes")
	}
}

func TestForum009StartURLAndExchange(t *testing.T) {
	t.Parallel()

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/auth/v1/token" || r.URL.Query().Get("grant_type") != "pkce" {
			http.Error(w, "bad request path", http.StatusBadRequest)
			return
		}
		if r.Header.Get("apikey") != "pub-key" {
			http.Error(w, "missing apikey", http.StatusUnauthorized)
			return
		}
		var body struct {
			AuthCode     string `json:"auth_code"`
			CodeVerifier string `json:"code_verifier"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			http.Error(w, "bad json", http.StatusBadRequest)
			return
		}
		if body.AuthCode == "fail" {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"error":"secret-provider-detail"}`))
			return
		}
		w.Header().Set("Content-Type", "application/json")
		if body.AuthCode == "no-email" {
			_, _ = w.Write([]byte(`{"user":{"id":"kakao-user"}}`))
			return
		}
		_, _ = w.Write([]byte(`{"access_token":"secret-token","user":{"id":"u-1","email":"jiwoo@example.com"}}`))
	}))
	t.Cleanup(srv.Close)

	p, err := identity.FromEnv(mapEnv(map[string]string{
		"AIFORUM_SUPABASE_URL": srv.URL,
		"AIFORUM_SUPABASE_KEY": "pub-key",
		"AIFORUM_SIGNIN":       "kakao",
	}))
	if err != nil {
		t.Fatalf("FromEnv: %v", err)
	}

	if _, err := p.StartURL("google", "http://localhost/cb", "chal"); err == nil {
		t.Fatal("disabled method must fail")
	}
	rawStart, err := p.StartURL("kakao", "http://localhost/cb", "chal")
	if err != nil {
		t.Fatalf("StartURL: %v", err)
	}
	u, err := url.Parse(rawStart)
	if err != nil || u.Path != "/auth/v1/authorize" || u.Query().Get("code_challenge_method") != "s256" {
		t.Fatalf("unexpected start URL: %q", rawStart)
	}
	if q := u.Query(); q.Get("scope") != "profile_nickname" || q.Has("scopes") {
		t.Fatalf("Kakao should only request nickname: %s", rawStart)
	}
	withoutEmail, err := p.Exchange(t.Context(), "no-email", "ver")
	if err != nil || withoutEmail.Subject != "kakao-user" || withoutEmail.Email != "" {
		t.Fatalf("Kakao identity without email: %+v, %v", withoutEmail, err)
	}

	id, err := p.Exchange(t.Context(), "good", "ver")
	if err != nil {
		t.Fatalf("Exchange: %v", err)
	}
	if id.Subject != "u-1" || id.Email != "jiwoo@example.com" {
		t.Fatalf("unexpected identity: %+v", id)
	}

	_, err = p.Exchange(t.Context(), "fail", "ver")
	if err == nil {
		t.Fatal("expected error on 401")
	}
	if strings.Contains(err.Error(), "secret-provider-detail") {
		t.Fatalf("error leaked response body: %v", err)
	}
}
