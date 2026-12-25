package identity

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"ai-forum/internal/domain"
)

const (
	kakaoUnlinkURL = "https://kapi.kakao.com/v1/user/unlink"
	// Kakao's codes for a person who is not connected to the app, or no longer exists.
	kakaoNotConnected = -101
	kakaoNoAccount    = -103
)

// Remover implements domain.IdentityRemover with Supabase's admin endpoints and Kakao's unlink.
type Remover struct {
	usersURL  string
	secretKey string
	kakaoKey  string
	client    *http.Client
}

var _ domain.IdentityRemover = (*Remover)(nil)

// Remover returns nil when AIFORUM_SUPABASE_SECRET_KEY is not set.
func (s *Supabase) Remover(getenv func(string) string) *Remover {
	secret := strings.TrimSpace(getenv("AIFORUM_SUPABASE_SECRET_KEY"))
	if secret == "" {
		return nil
	}
	return &Remover{
		usersURL:  s.baseURL + "/auth/v1/admin/users/",
		secretKey: secret,
		kakaoKey:  strings.TrimSpace(getenv("AIFORUM_KAKAO_ADMIN_KEY")),
		client:    s.client,
	}
}

// Disconnect ends the person's connection at Kakao, which Kakao requires when they leave. Google offers
// this only with the person's own token, which is never kept (ADR-0018).
func (r *Remover) Disconnect(ctx context.Context, subject string) error {
	status, body, err := r.user(ctx, http.MethodGet, subject)
	if err != nil {
		return err
	}
	if status == http.StatusNotFound {
		return nil
	}
	if status != http.StatusOK {
		return fmt.Errorf("read user: status %d", status)
	}
	var user struct {
		Identities []struct {
			Provider string `json:"provider"`
			Data     struct {
				Sub string `json:"sub"`
			} `json:"identity_data"`
		} `json:"identities"`
	}
	if err := json.Unmarshal(body, &user); err != nil {
		return fmt.Errorf("decode user: %w", err)
	}
	for _, id := range user.Identities {
		if id.Provider != "kakao" {
			continue
		}
		if err := r.unlinkKakao(ctx, id.Data.Sub); err != nil {
			return err
		}
	}
	return nil
}

// DeleteUser removes the person from Supabase for good. Someone already gone is what the caller wanted.
func (r *Remover) DeleteUser(ctx context.Context, subject string) error {
	status, _, err := r.user(ctx, http.MethodDelete, subject)
	if err != nil {
		return err
	}
	if status != http.StatusNotFound && status/100 != 2 {
		return fmt.Errorf("delete user: status %d", status)
	}
	return nil
}

func (r *Remover) user(ctx context.Context, method, subject string) (int, []byte, error) {
	req, err := http.NewRequestWithContext(ctx, method, r.usersURL+url.PathEscape(subject), nil)
	if err != nil {
		return 0, nil, errors.New("build user request")
	}
	req.Header.Set("apikey", r.secretKey)
	if !strings.HasPrefix(r.secretKey, "sb_") {
		// The older service_role key is a JWT that the auth server reads itself.
		req.Header.Set("Authorization", "Bearer "+r.secretKey)
	}
	return r.do(req)
}

func (r *Remover) unlinkKakao(ctx context.Context, userID string) error {
	if r.kakaoKey == "" {
		return errors.New("AIFORUM_KAKAO_ADMIN_KEY is needed to disconnect Kakao")
	}
	if _, err := strconv.ParseInt(userID, 10, 64); err != nil {
		return errors.New("unexpected Kakao user id")
	}
	form := url.Values{"target_id_type": {"user_id"}, "target_id": {userID}}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, kakaoUnlinkURL, strings.NewReader(form.Encode()))
	if err != nil {
		return fmt.Errorf("build Kakao request: %w", err)
	}
	req.Header.Set("Authorization", "KakaoAK "+r.kakaoKey)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded;charset=utf-8")
	status, body, err := r.do(req)
	if err != nil {
		return err
	}
	if status == http.StatusOK {
		return nil
	}
	var refusal struct {
		Code int `json:"code"`
	}
	_ = json.Unmarshal(body, &refusal)
	if refusal.Code == kakaoNotConnected || refusal.Code == kakaoNoAccount {
		return nil
	}
	return fmt.Errorf("disconnect Kakao: status %d, code %d", status, refusal.Code)
}

// do keeps the person's id, which is part of the address, out of the error.
func (r *Remover) do(req *http.Request) (int, []byte, error) {
	resp, err := r.client.Do(req)
	if err != nil {
		var failed *url.Error
		if errors.As(err, &failed) {
			err = failed.Err
		}
		return 0, nil, fmt.Errorf("%s %s: %w", req.Method, req.URL.Host, err)
	}
	defer func() { _ = resp.Body.Close() }()
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxTokenBytes))
	if err != nil {
		return 0, nil, fmt.Errorf("read %s: %w", req.URL.Host, err)
	}
	return resp.StatusCode, body, nil
}
