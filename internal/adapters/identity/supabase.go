package identity

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"ai-forum/internal/domain"
)

const (
	defaultMethods = "kakao,google"
	maxTokenBytes  = 1 << 20
	requestTimeout = 10 * time.Second
)

// Supabase implements domain.IdentityProvider using Supabase Auth's PKCE HTTP endpoints.
type Supabase struct {
	baseURL string
	apiKey  string
	methods []string
	client  *http.Client
}

// FromEnv builds a Supabase identity provider from environment variables.
// When both AIFORUM_SUPABASE_URL and AIFORUM_SUPABASE_KEY are empty it returns (nil, nil).
func FromEnv(getenv func(string) string) (*Supabase, error) {
	rawURL := strings.TrimSpace(getenv("AIFORUM_SUPABASE_URL"))
	apiKey := strings.TrimSpace(getenv("AIFORUM_SUPABASE_KEY"))
	if rawURL == "" && apiKey == "" {
		return nil, nil
	}
	if rawURL == "" || apiKey == "" {
		return nil, errors.New("configure both AIFORUM_SUPABASE_URL and AIFORUM_SUPABASE_KEY")
	}

	u, err := url.Parse(rawURL)
	if err != nil || u.Host == "" {
		return nil, errors.New("invalid AIFORUM_SUPABASE_URL")
	}
	if u.Scheme != "https" {
		host := u.Hostname()
		if u.Scheme != "http" || (host != "127.0.0.1" && host != "localhost") {
			return nil, errors.New("AIFORUM_SUPABASE_URL must use https")
		}
	}

	methods, err := parseMethods(getenv("AIFORUM_SIGNIN"))
	if err != nil {
		return nil, err
	}

	return &Supabase{
		baseURL: strings.TrimRight(rawURL, "/"),
		apiKey:  apiKey,
		methods: methods,
		client:  &http.Client{Timeout: requestTimeout},
	}, nil
}

func parseMethods(raw string) ([]string, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		raw = defaultMethods
	}
	parts := strings.Split(raw, ",")
	methods := make([]string, 0, len(parts))
	for _, p := range parts {
		m := strings.TrimSpace(p)
		if m != "kakao" && m != "google" {
			return nil, fmt.Errorf("unsupported sign-in method: %q", m)
		}
		if !slices.Contains(methods, m) {
			methods = append(methods, m)
		}
	}
	return methods, nil
}

// Methods lists the enabled sign-in providers.
func (s *Supabase) Methods() []string {
	return slices.Clone(s.methods)
}

// StartURL returns the Supabase OAuth authorization URL with the PKCE challenge.
func (s *Supabase) StartURL(method, returnURL, challenge string) (string, error) {
	if !slices.Contains(s.methods, method) {
		return "", fmt.Errorf("unsupported sign-in method: %q", method)
	}
	q := url.Values{
		"provider":              {method},
		"redirect_to":           {returnURL},
		"code_challenge":        {challenge},
		"code_challenge_method": {"s256"},
	}
	if method == "kakao" {
		// Supabase appends "scopes" to its defaults. Override "scope" to omit account_email.
		q.Set("scope", "profile_nickname")
	}
	return s.baseURL + "/auth/v1/authorize?" + q.Encode(), nil
}

// Exchange trades a PKCE auth code and verifier for the user's id and email.
// Access and refresh tokens in the response are discarded and never stored or logged.
func (s *Supabase) Exchange(ctx context.Context, code, verifier string) (domain.Identity, error) {
	body, err := json.Marshal(struct {
		AuthCode     string `json:"auth_code"`
		CodeVerifier string `json:"code_verifier"`
	}{
		AuthCode:     code,
		CodeVerifier: verifier,
	})
	if err != nil {
		return domain.Identity{}, fmt.Errorf("encode token request: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.baseURL+"/auth/v1/token?grant_type=pkce", bytes.NewReader(body))
	if err != nil {
		return domain.Identity{}, fmt.Errorf("build token request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("apikey", s.apiKey)

	resp, err := s.client.Do(req)
	if err != nil {
		return domain.Identity{}, fmt.Errorf("exchange auth code: %w", err)
	}
	defer resp.Body.Close()

	// Do not include response body in errors so provider details never leak.
	if resp.StatusCode != http.StatusOK {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, maxTokenBytes))
		return domain.Identity{}, fmt.Errorf("exchange auth code: status %d", resp.StatusCode)
	}

	var parsed struct {
		User struct {
			ID    string `json:"id"`
			Email string `json:"email"`
		} `json:"user"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, maxTokenBytes)).Decode(&parsed); err != nil {
		return domain.Identity{}, fmt.Errorf("decode token response: %w", err)
	}
	if parsed.User.ID == "" {
		return domain.Identity{}, errors.New("exchange auth code: missing user id")
	}
	return domain.Identity{
		Subject: parsed.User.ID,
		Email:   parsed.User.Email,
	}, nil
}
