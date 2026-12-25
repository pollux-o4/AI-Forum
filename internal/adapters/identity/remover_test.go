package identity_test

import (
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"ai-forum/internal/adapters/identity"
)

type transport func(*http.Request) (*http.Response, error)

func (f transport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

// 검증: FORUM-011. 카카오 연결을 먼저 끊고, 이미 끝난 일은 성공으로 본다.
//
//nolint:paralleltest // http.DefaultTransport를 바꾼다.
func TestForum011RemovesAtTheProviders(t *testing.T) {
	const kakaoUser = `{"identities":[{"provider":"google","identity_data":{"sub":"g"}},{"provider":"kakao","identity_data":{"sub":"42"}}]}`
	for _, tc := range []struct {
		name, secret, kakaoKey  string
		userStatus, kakaoStatus int
		kakaoBody               string
		wantDisconnectError     bool
		want                    []string
	}{
		{"connected", "sb_secret_x", "admin", 200, 200, `{"id":42}`, false, []string{"GET", "unlink 42", "DELETE"}},
		{"older key", "jwt", "admin", 200, 200, `{"id":42}`, false, []string{"GET", "unlink 42", "DELETE"}},
		{"already disconnected", "sb_secret_x", "admin", 200, 400, `{"code":-101}`, false, []string{"GET", "unlink 42", "DELETE"}},
		{"already deleted", "sb_secret_x", "admin", 404, 0, ``, false, []string{"GET", "DELETE"}},
		{"wrong Kakao key", "sb_secret_x", "bad", 200, 401, `{"code":-401}`, true, []string{"GET", "unlink 42"}},
		{"no Kakao key", "sb_secret_x", "", 200, 0, ``, true, []string{"GET"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var calls []string
			answer := func(status int, body string) (*http.Response, error) {
				rec := httptest.NewRecorder()
				rec.WriteHeader(status)
				_, _ = io.WriteString(rec, body)
				return rec.Result(), nil
			}
			previous := http.DefaultTransport
			t.Cleanup(func() { http.DefaultTransport = previous })
			http.DefaultTransport = transport(func(r *http.Request) (*http.Response, error) {
				if r.URL.String() == "https://kapi.kakao.com/v1/user/unlink" {
					if r.Header.Get("Authorization") != "KakaoAK "+tc.kakaoKey || r.FormValue("target_id_type") != "user_id" {
						t.Errorf("unexpected Kakao request: %v %v", r.Header, r.Form)
					}
					calls = append(calls, "unlink "+r.FormValue("target_id"))
					return answer(tc.kakaoStatus, tc.kakaoBody)
				}
				if r.URL.String() != "https://p.supabase.co/auth/v1/admin/users/sub-1" || r.Header.Get("apikey") != tc.secret {
					t.Errorf("unexpected Supabase request: %s", r.URL)
				}
				if hasBearer := r.Header.Get("Authorization") != ""; hasBearer == strings.HasPrefix(tc.secret, "sb_") {
					t.Error("only the older JWT key goes in Authorization")
				}
				calls = append(calls, r.Method)
				return answer(tc.userStatus, kakaoUser)
			})

			env := mapEnv(map[string]string{
				"AIFORUM_SUPABASE_URL": "https://p.supabase.co", "AIFORUM_SUPABASE_KEY": "anon",
				"AIFORUM_SUPABASE_SECRET_KEY": tc.secret, "AIFORUM_KAKAO_ADMIN_KEY": tc.kakaoKey,
			})
			provider, err := identity.FromEnv(env)
			if err != nil {
				t.Fatal(err)
			}
			remover := provider.Remover(env)
			err = remover.Disconnect(t.Context(), "sub-1")
			if (err != nil) != tc.wantDisconnectError {
				t.Fatalf("disconnect: %v", err)
			}
			if err == nil {
				if err := remover.DeleteUser(t.Context(), "sub-1"); err != nil {
					t.Fatal(err)
				}
			}
			if !slices.Equal(calls, tc.want) {
				t.Fatalf("want %v, got %v", tc.want, calls)
			}
		})
	}
}
