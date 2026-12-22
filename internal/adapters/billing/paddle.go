// Package billing implements domain.BillingGateway on Paddle Billing (ADR-0016).
package billing

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"ai-forum/internal/domain"
)

const (
	liveBaseURL    = "https://api.paddle.com"
	sandboxBaseURL = "https://sandbox-api.paddle.com"

	envAPIKey        = "PADDLE_API_KEY"
	envEnvironment   = "PADDLE_ENV"
	envWebhookSecret = "PADDLE_WEBHOOK_SECRET"
	envPriceLite     = "PADDLE_PRICE_LITE"
	envPricePro      = "PADDLE_PRICE_PRO"
	envPriceMax      = "PADDLE_PRICE_MAX"

	// accountKey is the custom_data key that ties a Paddle transaction or subscription to an account.
	accountKey = "account_id"
	maxBody    = 1 << 20
)

// Config is everything a Paddle gateway needs. Prices maps each paid plan to its Paddle price id.
type Config struct {
	APIKey        string
	WebhookSecret string
	Prices        map[domain.PlanID]string
	BaseURL       string
	HTTPClient    *http.Client
	Now           func() time.Time
}

// Paddle talks to the Paddle Billing API and verifies its webhooks.
type Paddle struct {
	apiKey  string
	secret  string
	baseURL string
	prices  map[domain.PlanID]string
	plans   map[string]domain.PlanID
	client  *http.Client
	now     func() time.Time
}

var _ domain.BillingGateway = (*Paddle)(nil)

// New validates the config and fills defaults for the base URL, HTTP client and clock.
func New(cfg Config) (*Paddle, error) {
	if cfg.APIKey == "" || cfg.WebhookSecret == "" {
		return nil, errors.New("paddle: api key and webhook secret are required")
	}
	p := &Paddle{
		apiKey:  cfg.APIKey,
		secret:  cfg.WebhookSecret,
		baseURL: strings.TrimRight(cfg.BaseURL, "/"),
		prices:  cfg.Prices,
		plans:   make(map[string]domain.PlanID),
		client:  cfg.HTTPClient,
		now:     cfg.Now,
	}
	if p.baseURL == "" {
		p.baseURL = liveBaseURL
	}
	if p.client == nil {
		p.client = &http.Client{Timeout: 15 * time.Second}
	}
	if p.now == nil {
		p.now = time.Now
	}
	for _, plan := range domain.Plans() {
		if plan.ID == domain.PlanFree {
			continue
		}
		price := cfg.Prices[plan.ID]
		if price == "" {
			return nil, fmt.Errorf("paddle: no price configured for plan %s", plan.ID)
		}
		if other, dup := p.plans[price]; dup {
			return nil, fmt.Errorf("paddle: plans %s and %s share one price", other, plan.ID)
		}
		p.plans[price] = plan.ID
	}
	return p, nil
}

// FromEnv builds the gateway from environment variables. It returns nil, nil when PADDLE_API_KEY
// is unset, so the service runs without billing. Errors name missing variables, never their values.
func FromEnv(getenv func(string) string) (*Paddle, error) {
	apiKey := getenv(envAPIKey)
	if apiKey == "" {
		return nil, nil
	}
	required := []struct {
		plan domain.PlanID
		env  string
	}{
		{domain.PlanLite, envPriceLite},
		{domain.PlanPro, envPricePro},
		{domain.PlanMax, envPriceMax},
	}
	var missing []string
	if getenv(envWebhookSecret) == "" {
		missing = append(missing, envWebhookSecret)
	}
	prices := make(map[domain.PlanID]string, len(required))
	for _, r := range required {
		prices[r.plan] = getenv(r.env)
		if prices[r.plan] == "" {
			missing = append(missing, r.env)
		}
	}
	if len(missing) > 0 {
		return nil, fmt.Errorf("paddle: missing environment variables: %s", strings.Join(missing, ", "))
	}
	base := liveBaseURL
	if getenv(envEnvironment) == "sandbox" {
		base = sandboxBaseURL
	}
	return New(Config{
		APIKey:        apiKey,
		WebhookSecret: getenv(envWebhookSecret),
		Prices:        prices,
		BaseURL:       base,
	})
}

type transactionRequest struct {
	Items      []transactionItem `json:"items"`
	CustomData map[string]string `json:"custom_data"`
	CustomerID string            `json:"customer_id,omitempty"`
}

type transactionItem struct {
	PriceID  string `json:"price_id"`
	Quantity int    `json:"quantity"`
}

// CheckoutURL opens a Paddle transaction for the plan and returns its hosted checkout link.
// The account id travels in custom_data so the webhook can find the account again.
func (p *Paddle) CheckoutURL(ctx context.Context, account domain.Account, plan domain.PlanID) (string, error) {
	price := p.prices[plan]
	if price == "" {
		return "", fmt.Errorf("paddle: plan %s has no price", plan)
	}
	req := transactionRequest{
		Items:      []transactionItem{{PriceID: price, Quantity: 1}},
		CustomData: map[string]string{accountKey: account.ID},
		CustomerID: account.BillingRef,
	}
	var res struct {
		Data struct {
			Checkout struct {
				URL string `json:"url"`
			} `json:"checkout"`
		} `json:"data"`
	}
	if err := p.do(ctx, http.MethodPost, "/transactions", req, &res); err != nil {
		return "", err
	}
	if res.Data.Checkout.URL == "" {
		return "", errors.New("paddle: transaction has no checkout url")
	}
	return res.Data.Checkout.URL, nil
}

// PortalURL returns a short-lived link to the customer's self-service portal. Paddle issues
// these per request, so the link is never stored.
func (p *Paddle) PortalURL(ctx context.Context, account domain.Account) (string, error) {
	if account.BillingRef == "" {
		return "", errors.New("paddle: account has no billing customer")
	}
	var res struct {
		Data struct {
			URLs struct {
				General struct {
					Overview string `json:"overview"`
				} `json:"general"`
			} `json:"urls"`
		} `json:"data"`
	}
	path := "/customers/" + url.PathEscape(account.BillingRef) + "/portal-sessions"
	if err := p.do(ctx, http.MethodPost, path, nil, &res); err != nil {
		return "", err
	}
	if res.Data.URLs.General.Overview == "" {
		return "", errors.New("paddle: portal session has no overview url")
	}
	return res.Data.URLs.General.Overview, nil
}

// do sends one authenticated call. Errors carry the status code only, never the key or the body.
func (p *Paddle) do(ctx context.Context, method, path string, in, out any) error {
	var body io.Reader
	if in != nil {
		raw, err := json.Marshal(in)
		if err != nil {
			return fmt.Errorf("paddle: encode request: %w", err)
		}
		body = bytes.NewReader(raw)
	}
	req, err := http.NewRequestWithContext(ctx, method, p.baseURL+path, body)
	if err != nil {
		return fmt.Errorf("paddle: build request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+p.apiKey)
	if in != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := p.client.Do(req)
	if err != nil {
		return fmt.Errorf("paddle: %s %s: request failed", method, path)
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		return fmt.Errorf("paddle: %s %s: status %d", method, path, resp.StatusCode)
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, maxBody)).Decode(out); err != nil {
		return fmt.Errorf("paddle: %s %s: decode response", method, path)
	}
	return nil
}
