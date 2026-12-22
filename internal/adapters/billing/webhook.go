package billing

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"ai-forum/internal/domain"
)

const (
	signatureHeader = "Paddle-Signature"
	// timestampTolerance is Paddle's default replay window. Tighter than this rejects honest
	// retries; looser lets a captured event be replayed.
	timestampTolerance = 5 * time.Second
	subscriptionPrefix = "subscription."
)

type webhookEvent struct {
	EventType  string `json:"event_type"`
	OccurredAt string `json:"occurred_at"`
	Data       struct {
		ID         string         `json:"id"`
		Status     string         `json:"status"`
		CustomerID string         `json:"customer_id"`
		CustomData map[string]any `json:"custom_data"`
		Items      []struct {
			Price struct {
				ID string `json:"id"`
			} `json:"price"`
		} `json:"items"`
	} `json:"data"`
}

// ParseEvent verifies the Paddle-Signature header over the raw body, then maps a subscription
// event to a plan change. Other events and events without our account id return ok=false.
func (p *Paddle) ParseEvent(header http.Header, body []byte) (domain.PlanChange, bool, error) {
	if err := p.verify(header.Values(signatureHeader), body); err != nil {
		return domain.PlanChange{}, false, err
	}
	var ev webhookEvent
	if err := json.Unmarshal(body, &ev); err != nil {
		return domain.PlanChange{}, false, errors.New("paddle: malformed event body")
	}
	if !strings.HasPrefix(ev.EventType, subscriptionPrefix) {
		return domain.PlanChange{}, false, nil
	}
	accountID, _ := ev.Data.CustomData[accountKey].(string)
	if accountID == "" {
		return domain.PlanChange{}, false, nil
	}
	if ev.Data.ID == "" {
		return domain.PlanChange{}, false, errors.New("paddle: subscription has no id")
	}
	plan, err := p.planOf(ev)
	if err != nil {
		return domain.PlanChange{}, false, err
	}
	at, err := time.Parse(time.RFC3339Nano, ev.OccurredAt)
	if err != nil {
		return domain.PlanChange{}, false, errors.New("paddle: malformed occurred_at")
	}
	return domain.PlanChange{
		AccountID:       accountID,
		SubscriptionRef: ev.Data.ID,
		Plan:            plan,
		BillingRef:      ev.Data.CustomerID,
		At:              at,
	}, true, nil
}

// planOf keeps the paid plan while the subscription is usable and drops to free once it stops.
func (p *Paddle) planOf(ev webhookEvent) (domain.PlanID, error) {
	var paid domain.PlanID
	for _, item := range ev.Data.Items {
		plan, ok := p.plans[item.Price.ID]
		if !ok {
			return "", errors.New("paddle: subscription has an unknown price")
		}
		if paid != "" && paid != plan {
			return "", errors.New("paddle: subscription mixes plans")
		}
		paid = plan
	}
	if paid == "" {
		return "", errors.New("paddle: subscription has no items")
	}
	switch ev.Data.Status {
	case "active", "trialing", "past_due":
		return paid, nil
	case "canceled", "paused":
		return domain.PlanFree, nil
	default:
		return "", errors.New("paddle: unknown subscription status")
	}
}

// verify checks the HMAC over "ts:body" against every h1 value (several appear during secret
// rotation) in constant time, then checks the timestamp against the replay window.
func (p *Paddle) verify(headers []string, body []byte) error {
	ts, sigs, err := parseSignature(headers)
	if err != nil {
		return err
	}
	mac := hmac.New(sha256.New, []byte(p.secret))
	mac.Write([]byte(ts.raw + ":"))
	mac.Write(body)
	expected := mac.Sum(nil)

	valid := false
	for _, sig := range sigs {
		if hmac.Equal(sig, expected) {
			valid = true
		}
	}
	if !valid {
		return errors.New("paddle: invalid webhook signature")
	}
	sent := time.Unix(ts.unix, 0)
	if d := p.now().Sub(sent); d > timestampTolerance || d < -timestampTolerance {
		return errors.New("paddle: webhook timestamp outside tolerance")
	}
	return nil
}

type timestamp struct {
	raw  string
	unix int64
}

func parseSignature(headers []string) (timestamp, [][]byte, error) {
	var (
		ts   timestamp
		sigs [][]byte
		seen bool
	)
	for _, value := range headers {
		for _, part := range strings.Split(value, ";") {
			key, val, ok := strings.Cut(strings.TrimSpace(part), "=")
			if !ok {
				continue
			}
			switch key {
			case "ts":
				n, err := strconv.ParseInt(val, 10, 64)
				if err != nil {
					return timestamp{}, nil, errors.New("paddle: malformed signature timestamp")
				}
				ts = timestamp{raw: val, unix: n}
				seen = true
			case "h1":
				if b, err := hex.DecodeString(val); err == nil {
					sigs = append(sigs, b)
				}
			}
		}
	}
	if !seen || len(sigs) == 0 {
		return timestamp{}, nil, fmt.Errorf("paddle: %s header missing ts or h1", signatureHeader)
	}
	return ts, sigs, nil
}
