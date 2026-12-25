package domain

import (
	"errors"
	"time"
)

// PlanID names a subscription tier (DATA-003).
type PlanID string

const (
	PlanFree PlanID = "free"
	PlanLite PlanID = "lite"
	PlanPro  PlanID = "pro"
)

// Engine says who writes the speeches of a forum. Demo speeches are scripted and cost nothing;
// the others are model classes bought by the service.
type Engine string

const (
	EngineDemo     Engine = "demo"
	EngineLight    Engine = "light"
	EngineStandard Engine = "standard"
)

// Hosted reports whether the service pays for the speeches.
func (e Engine) Hosted() bool { return e != "" && e != EngineDemo }

// Credits charged per piece of hosted work. A quick analysis is the unit.
const (
	QuickAnalysisCredits = 1
	ForumCredits         = 5
)

// Plan is what a subscriber gets each month.
type Plan struct {
	ID       PlanID `json:"id"`
	Name     string `json:"name"`
	Credits  int    `json:"credits"`
	Engine   Engine `json:"engine"`
	Experts  int    `json:"experts"`
	PriceKRW int    `json:"price_krw"`
}

// Plans returns every tier from cheapest to most capable. It is the only place that defines them.
//
// shortcut: 금액·한도는 공식 단가로 어림한 원가 기준, 결제를 열기 전 실제 청구액으로 확정.
func Plans() []Plan {
	return []Plan{
		{ID: PlanFree, Name: "무료", Credits: 10, Engine: EngineLight, Experts: 3},
		{ID: PlanLite, Name: "Lite", Credits: 60, Engine: EngineLight, Experts: 4, PriceKRW: 9900},
		{ID: PlanPro, Name: "Pro", Credits: 200, Engine: EngineStandard, Experts: 5, PriceKRW: 29000},
	}
}

// PlanByID returns the plan, or false for an unknown id.
func PlanByID(id PlanID) (Plan, bool) {
	for _, p := range Plans() {
		if p.ID == id {
			return p, true
		}
	}
	return Plan{}, false
}

// Account is one subscriber. Visitors get a free account without signing up.
type Account struct {
	ID         string
	Plan       PlanID    // the best of the account's subscriptions
	Anchor     time.Time // the monthly allowance renews on this day and time
	BillingRef string    // the payment provider's customer id
	CreatedAt  time.Time
	Email      string // set once the account is kept by signing in
	Kept       bool   // an identity can bring this account back
}

// Allowance is the state of an account's monthly credits.
type Allowance struct {
	Plan     Plan      `json:"plan"`
	Used     int       `json:"used"`
	Left     int       `json:"left"`
	ResetsAt time.Time `json:"resets_at"`
}

// ErrAllowanceSpent means the account has too few credits left this month.
//
//nolint:staticcheck // ST1005: 사용자에게 그대로 보이는 한국어 문장이라 마침표로 끝난다.
var ErrAllowanceSpent = errors.New("이번 달 이용량을 모두 사용했어요.")

// ErrServiceBusy means today's shared budget for free use is spent.
//
//nolint:staticcheck // ST1005: 사용자에게 그대로 보이는 한국어 문장이라 마침표로 끝난다.
var ErrServiceBusy = errors.New("오늘 제공하는 무료 이용량이 모두 소진됐어요. 내일 다시 이용할 수 있어요.")

// ErrHostedUnavailable means no model provider is configured, or none of them answered.
//
//nolint:staticcheck // ST1005: 사용자에게 그대로 보이는 한국어 문장이라 마침표로 끝난다.
var ErrHostedUnavailable = errors.New("현재 AI가 응답할 수 없어요. 잠시 후 다시 시도해 주세요.")

// BillingPeriod returns the monthly period containing now for an allowance anchored at anchor.
// Anchors on day 29 to 31 fall on the last day of shorter months.
func BillingPeriod(anchor, now time.Time) (start, end time.Time) {
	anchor, now = anchor.UTC(), now.UTC()
	months := (now.Year()-anchor.Year())*12 + int(now.Month()) - int(anchor.Month())
	if addMonths(anchor, months).After(now) {
		months--
	}
	return addMonths(anchor, months), addMonths(anchor, months+1)
}

func addMonths(t time.Time, n int) time.Time {
	first := time.Date(t.Year(), t.Month()+time.Month(n), 1, t.Hour(), t.Minute(), t.Second(), t.Nanosecond(), time.UTC)
	lastDay := first.AddDate(0, 1, -1).Day()
	return first.AddDate(0, 0, min(t.Day(), lastDay)-1)
}
