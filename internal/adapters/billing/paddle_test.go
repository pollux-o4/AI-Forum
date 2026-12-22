package billing

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"ai-forum/internal/domain"
)

const (
	testSecret = "whsec_test_only"
	testKey    = "pdl_test_key_only"
	priceLite  = "pri_lite"
	pricePro   = "pri_pro"
	priceMax   = "pri_max"
	updatedEvt = "subscription.updated"
)

var fixedNow = time.Date(2026, 12, 23, 9, 0, 0, 0, time.UTC)

func newGateway(t *testing.T, baseURL string) *Paddle {
	t.Helper()
	p, err := New(Config{
		APIKey:        testKey,
		WebhookSecret: testSecret,
		Prices:        map[domain.PlanID]string{domain.PlanLite: priceLite, domain.PlanPro: pricePro, domain.PlanMax: priceMax},
		BaseURL:       baseURL,
		Now:           func() time.Time { return fixedNow },
	})
	if err != nil {
		t.Fatal(err)
	}
	return p
}

// signed builds a Paddle-Signature header with one h1 per secret, all over the same ts:body.
func signed(ts string, body []byte, secrets ...string) http.Header {
	var parts []string
	parts = append(parts, "ts="+ts)
	for _, s := range secrets {
		mac := hmac.New(sha256.New, []byte(s))
		mac.Write([]byte(ts + ":"))
		mac.Write(body)
		parts = append(parts, "h1="+hex.EncodeToString(mac.Sum(nil)))
	}
	h := http.Header{}
	h.Set(signatureHeader, strings.Join(parts, ";"))
	return h
}

func nowTS(offset time.Duration) string {
	return strconv.FormatInt(fixedNow.Add(offset).Unix(), 10)
}

func eventBody(eventType, status, price, accountID string) []byte {
	custom := map[string]any{}
	if accountID != "" {
		custom["account_id"] = accountID
	}
	b, _ := json.Marshal(map[string]any{
		"event_type":  eventType,
		"occurred_at": fixedNow.Format(time.RFC3339),
		"data": map[string]any{
			"status":      status,
			"id":          "sub_1",
			"customer_id": "ctm_1",
			"custom_data": custom,
			"items":       []map[string]any{{"price": map[string]any{"id": price}}},
		},
	})
	return b
}

func TestParseEvent(t *testing.T) {
	t.Parallel()
	okBody := eventBody(updatedEvt, "active", priceLite, "acc_1")
	tests := []struct {
		name     string
		header   http.Header
		body     []byte
		wantPlan domain.PlanID
		wantOK   bool
		wantErr  bool
	}{
		{"active keeps lite", signed(nowTS(0), okBody, testSecret), okBody, domain.PlanLite, true, false},
		{"trialing keeps pro", signed(nowTS(0), eventBody(updatedEvt, "trialing", pricePro, "acc_1"), testSecret), eventBody(updatedEvt, "trialing", pricePro, "acc_1"), domain.PlanPro, true, false},
		{"past_due keeps max", signed(nowTS(0), eventBody(updatedEvt, "past_due", priceMax, "acc_1"), testSecret), eventBody(updatedEvt, "past_due", priceMax, "acc_1"), domain.PlanMax, true, false},
		{"canceled drops to free", signed(nowTS(0), eventBody(updatedEvt, "canceled", priceLite, "acc_1"), testSecret), eventBody(updatedEvt, "canceled", priceLite, "acc_1"), domain.PlanFree, true, false},
		{"paused drops to free", signed(nowTS(0), eventBody(updatedEvt, "paused", pricePro, "acc_1"), testSecret), eventBody(updatedEvt, "paused", pricePro, "acc_1"), domain.PlanFree, true, false},
		{"unknown status is an error", signed(nowTS(0), eventBody(updatedEvt, "weird", priceLite, "acc_1"), testSecret), eventBody(updatedEvt, "weird", priceLite, "acc_1"), "", false, true},
		{"rotated secret accepted", signed(nowTS(0), okBody, "whsec_old", testSecret), okBody, domain.PlanLite, true, false},
		{"wrong secret rejected", signed(nowTS(0), okBody, "whsec_other"), okBody, "", false, true},
		{"stale timestamp rejected", signed(nowTS(-6*time.Second), okBody, testSecret), okBody, "", false, true},
		{"future timestamp rejected", signed(nowTS(6*time.Second), okBody, testSecret), okBody, "", false, true},
		{"tampered body rejected", signed(nowTS(0), okBody, testSecret), eventBody(updatedEvt, "active", priceMax, "acc_1"), "", false, true},
		{"missing header rejected", http.Header{}, okBody, "", false, true},
		{"missing h1 rejected", http.Header{signatureHeader: []string{"ts=" + nowTS(0)}}, okBody, "", false, true},
		{"unknown price is an error", signed(nowTS(0), eventBody(updatedEvt, "active", "pri_other", "acc_1"), testSecret), eventBody(updatedEvt, "active", "pri_other", "acc_1"), "", false, true},
		{"other event type ignored", signed(nowTS(0), eventBody("transaction.completed", "active", priceLite, "acc_1"), testSecret), eventBody("transaction.completed", "active", priceLite, "acc_1"), "", false, false},
		{"event without our account ignored", signed(nowTS(0), eventBody(updatedEvt, "active", priceLite, ""), testSecret), eventBody(updatedEvt, "active", priceLite, ""), "", false, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			p := newGateway(t, "")
			change, ok, err := p.ParseEvent(tt.header, tt.body)
			if (err != nil) != tt.wantErr {
				t.Fatalf("err = %v, wantErr %v", err, tt.wantErr)
			}
			if ok != tt.wantOK {
				t.Fatalf("ok = %v, want %v", ok, tt.wantOK)
			}
			if !ok {
				return
			}
			if change.Plan != tt.wantPlan || change.AccountID != "acc_1" || change.BillingRef != "ctm_1" {
				t.Fatalf("change = %+v", change)
			}
			if !change.At.Equal(fixedNow) {
				t.Fatalf("At = %v, want %v", change.At, fixedNow)
			}
		})
	}
}

func TestCheckoutAndPortal(t *testing.T) {
	t.Parallel()
	account := domain.Account{ID: "acc_1"}
	withCustomer := domain.Account{ID: "acc_1", BillingRef: "ctm_1"}
	tests := []struct {
		name     string
		account  domain.Account
		plan     domain.PlanID
		portal   bool
		status   int
		wantURL  string
		wantPath string
		wantBody map[string]any
		wantErr  bool
	}{
		{
			name: "checkout without customer", account: account, plan: domain.PlanLite,
			status: http.StatusCreated, wantURL: "https://pay.example/txn_1", wantPath: "/transactions",
			wantBody: map[string]any{
				"items":       []any{map[string]any{"price_id": priceLite, "quantity": 1.0}},
				"custom_data": map[string]any{"account_id": "acc_1"},
			},
		},
		{
			name: "checkout reuses customer", account: withCustomer, plan: domain.PlanMax,
			status: http.StatusCreated, wantURL: "https://pay.example/txn_2", wantPath: "/transactions",
			wantBody: map[string]any{
				"items":       []any{map[string]any{"price_id": priceMax, "quantity": 1.0}},
				"custom_data": map[string]any{"account_id": "acc_1"},
				"customer_id": "ctm_1",
			},
		},
		{name: "checkout provider error", account: account, plan: domain.PlanLite, status: http.StatusInternalServerError, wantErr: true},
		{name: "free plan has no price", account: account, plan: domain.PlanFree, wantErr: true},
		{
			name: "portal session", account: withCustomer, portal: true,
			status: http.StatusCreated, wantURL: "https://portal.example/ctm_1", wantPath: "/customers/ctm_1/portal-sessions",
		},
		{name: "portal needs customer", account: account, portal: true, wantErr: true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			var gotPath string
			var gotBody map[string]any
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				gotPath = r.URL.Path
				if r.Header.Get("Authorization") != "Bearer "+testKey {
					w.WriteHeader(http.StatusUnauthorized)
					return
				}
				if r.ContentLength > 0 {
					raw, _ := io.ReadAll(r.Body)
					_ = json.Unmarshal(raw, &gotBody)
				}
				w.WriteHeader(tt.status)
				if tt.status >= 300 {
					return
				}
				_, _ = fmt.Fprintf(w, `{"data":{"checkout":{"url":%q},"urls":{"general":{"overview":%q}}}}`, tt.wantURL, tt.wantURL)
			}))
			defer srv.Close()
			p := newGateway(t, srv.URL)

			var got string
			var err error
			if tt.portal {
				got, err = p.PortalURL(context.Background(), tt.account)
			} else {
				got, err = p.CheckoutURL(context.Background(), tt.account, tt.plan)
			}
			if (err != nil) != tt.wantErr {
				t.Fatalf("err = %v, wantErr %v", err, tt.wantErr)
			}
			if err != nil && strings.Contains(err.Error(), testKey) {
				t.Fatal("error leaks the api key")
			}
			if got != tt.wantURL {
				t.Fatalf("url = %q, want %q", got, tt.wantURL)
			}
			if tt.wantPath != "" && gotPath != tt.wantPath {
				t.Fatalf("path = %q, want %q", gotPath, tt.wantPath)
			}
			if tt.wantBody != nil {
				x, _ := json.Marshal(gotBody)
				y, _ := json.Marshal(tt.wantBody)
				if string(x) != string(y) {
					t.Fatalf("body = %s, want %s", x, y)
				}
			}
		})
	}
}

func TestFromEnv(t *testing.T) {
	t.Parallel()
	full := map[string]string{
		envAPIKey: testKey, envWebhookSecret: testSecret,
		envPriceLite: priceLite, envPricePro: pricePro, envPriceMax: priceMax,
	}
	with := func(overrides map[string]string) map[string]string {
		m := map[string]string{}
		for k, v := range full {
			m[k] = v
		}
		for k, v := range overrides {
			m[k] = v
		}
		return m
	}
	tests := []struct {
		name     string
		env      map[string]string
		wantNil  bool
		wantErr  []string
		wantBase string
	}{
		{"no api key disables billing", map[string]string{}, true, nil, ""},
		{"live by default", full, false, nil, liveBaseURL},
		{"sandbox selected", with(map[string]string{envEnvironment: "sandbox"}), false, nil, sandboxBaseURL},
		{"missing secret and max price named", with(map[string]string{envWebhookSecret: "", envPriceMax: ""}), false, []string{envWebhookSecret, envPriceMax}, ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			p, err := FromEnv(func(k string) string { return tt.env[k] })
			if tt.wantNil {
				if p != nil || err != nil {
					t.Fatalf("got %v, %v; want nil, nil", p, err)
				}
				return
			}
			if len(tt.wantErr) > 0 {
				if err == nil {
					t.Fatal("want error")
				}
				for _, name := range tt.wantErr {
					if !strings.Contains(err.Error(), name) {
						t.Fatalf("error %q does not name %s", err, name)
					}
				}
				if strings.Contains(err.Error(), testKey) || strings.Contains(err.Error(), testSecret) {
					t.Fatal("error leaks a value")
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if p.baseURL != tt.wantBase {
				t.Fatalf("base = %q, want %q", p.baseURL, tt.wantBase)
			}
		})
	}
}
