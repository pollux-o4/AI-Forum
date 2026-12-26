package app

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"net/http"
	"time"

	"ai-forum/internal/domain"
)

// ErrPaymentsClosed means no payment provider is configured yet (ADR-0016).
//
//nolint:staticcheck // ST1005: 사용자에게 그대로 보이는 한국어 문장이라 마침표로 끝난다.
var ErrPaymentsClosed = errors.New("결제 기능은 준비 중이에요.")

// ErrAlreadySubscribed keeps one account from paying for two subscriptions.
//
//nolint:staticcheck // ST1005: 사용자에게 그대로 보이는 한국어 문장이라 마침표로 끝난다.
var ErrAlreadySubscribed = errors.New("이미 구독 중이에요. 현재 구독을 해지한 뒤 다시 선택해 주세요.")

// ErrInvalidPlan means the requested plan is free or does not exist.
var ErrInvalidPlan = errors.New("invalid plan")

// ErrInvalidBillingEvent means the payment provider's event failed verification or was malformed.
var ErrInvalidBillingEvent = errors.New("invalid billing event")

// ErrNoBillingAccount means the account has never been billed, so it has no portal to open.
//
//nolint:staticcheck // ST1005: 사용자에게 그대로 보이는 한국어 문장이라 마침표로 끝난다.
var ErrNoBillingAccount = errors.New("등록된 결제 계정이 없어요.")

// Accounts owns free and paid accounts, their access keys and their monthly credits (DATA-003).
type Accounts struct {
	store    domain.AccountStore
	billing  domain.BillingGateway
	now      func() time.Time
	freePool int
}

// AccountsOption configures Accounts.
type AccountsOption func(*Accounts)

// WithClock injects the time source so allowance periods are deterministic in tests.
func WithClock(now func() time.Time) AccountsOption {
	return func(a *Accounts) {
		if now != nil {
			a.now = now
		}
	}
}

// WithFreePool caps what all free accounts may spend per UTC day together. 0 means no cap.
func WithFreePool(dailyCredits int) AccountsOption {
	return func(a *Accounts) { a.freePool = max(dailyCredits, 0) }
}

var _ Ledger = (*Accounts)(nil)

// NoLedger charges nothing: the owner's own programs answer (ADR-0028).
type NoLedger struct{}

// Spend implements Ledger.
func (NoLedger) Spend(context.Context, string, string, int) error { return nil }

// Refund implements Ledger.
func (NoLedger) Refund(context.Context, string, string) error { return nil }

// NewAccounts constructs Accounts. A nil billing gateway keeps payments closed.
func NewAccounts(store domain.AccountStore, billing domain.BillingGateway, opts ...AccountsOption) *Accounts {
	a := &Accounts{store: store, billing: billing, now: time.Now}
	for _, opt := range opts {
		opt(a)
	}
	return a
}

// ownerAccountID is the one account of a personal server.
const ownerAccountID = "owner"

// Owner returns the account of a personal server, opening it on the first start (ADR-0028).
func (a *Accounts) Owner(ctx context.Context) (domain.Account, error) {
	account, err := a.store.AccountByID(ctx, ownerAccountID)
	if errors.Is(err, domain.ErrNotFound) {
		account, _, err = a.open(ctx, ownerAccountID)
	}
	return account, err
}

// Open creates a free account. The returned key is shown once; only its hash is stored.
func (a *Accounts) Open(ctx context.Context) (domain.Account, string, error) {
	return a.open(ctx, randomID("acct"))
}

func (a *Accounts) open(ctx context.Context, id string) (domain.Account, string, error) {
	now := a.now().UTC()
	account := domain.Account{
		ID:        id,
		Plan:      domain.PlanFree,
		Anchor:    now,
		CreatedAt: now,
	}
	key := newAccessKey()
	if err := a.store.CreateAccount(ctx, account, hashKey(key)); err != nil {
		return domain.Account{}, "", fmt.Errorf("create account: %w", err)
	}
	return account, key, nil
}

// Find returns the account that owns the key, or domain.ErrNotFound.
func (a *Accounts) Find(ctx context.Context, key string) (domain.Account, error) {
	if key == "" {
		return domain.Account{}, domain.ErrNotFound
	}
	return a.store.AccountByKey(ctx, hashKey(key))
}

// NewKey issues another key for the account, so it can be restored on another device.
func (a *Accounts) NewKey(ctx context.Context, accountID string) (string, error) {
	if _, err := a.store.AccountByID(ctx, accountID); err != nil {
		return "", err
	}
	key := newAccessKey()
	if err := a.store.AddKey(ctx, accountID, hashKey(key), a.now().UTC()); err != nil {
		return "", fmt.Errorf("add key: %w", err)
	}
	return key, nil
}

// Allowance reports the account's credits for the billing period containing now.
func (a *Accounts) Allowance(ctx context.Context, account domain.Account) (domain.Allowance, error) {
	plan, ok := domain.PlanByID(account.Plan)
	if !ok {
		return domain.Allowance{}, fmt.Errorf("unknown plan %q", account.Plan)
	}
	start, end := domain.BillingPeriod(account.Anchor, a.now())
	used, err := a.store.CreditsUsed(ctx, account.ID, start)
	if err != nil {
		return domain.Allowance{}, fmt.Errorf("count credits: %w", err)
	}
	return domain.Allowance{
		Plan:     plan,
		Used:     used,
		Left:     max(plan.Credits-used, 0),
		ResetsAt: end,
	}, nil
}

// Spend reserves cost credits for ref. Repeating the same ref costs nothing more.
func (a *Accounts) Spend(ctx context.Context, accountID, ref string, cost int) error {
	account, err := a.store.AccountByID(ctx, accountID)
	if err != nil {
		return err
	}
	plan, ok := domain.PlanByID(account.Plan)
	if !ok {
		return fmt.Errorf("unknown plan %q", account.Plan)
	}
	now := a.now().UTC()
	start, _ := domain.BillingPeriod(account.Anchor, now)
	r := domain.Reservation{
		AccountID: accountID,
		Ref:       ref,
		Cost:      cost,
		Limit:     plan.Credits,
		Since:     start,
		At:        now,
	}
	if account.Plan == domain.PlanFree && a.freePool > 0 {
		r.PoolLimit = a.freePool
		r.PoolSince = time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	}
	return a.store.Reserve(ctx, r)
}

// Refund gives back the credits reserved for ref, for example when the work failed.
func (a *Accounts) Refund(ctx context.Context, accountID, ref string) error {
	return a.store.Refund(ctx, accountID, ref)
}

// CanBuy reports whether a payment provider is configured.
func (a *Accounts) CanBuy() bool { return a.billing != nil }

// CheckoutURL returns the provider's page for buying a paid plan.
func (a *Accounts) CheckoutURL(ctx context.Context, account domain.Account, plan domain.PlanID) (string, error) {
	if p, ok := domain.PlanByID(plan); !ok || p.ID == domain.PlanFree {
		return "", ErrInvalidPlan
	}
	if a.billing == nil {
		return "", ErrPaymentsClosed
	}
	if account.Plan != domain.PlanFree {
		return "", ErrAlreadySubscribed
	}
	return a.billing.CheckoutURL(ctx, account, plan)
}

// PortalURL returns the provider's page for managing an existing subscription.
func (a *Accounts) PortalURL(ctx context.Context, account domain.Account) (string, error) {
	if a.billing == nil {
		return "", ErrPaymentsClosed
	}
	if account.BillingRef == "" {
		return "", ErrNoBillingAccount
	}
	return a.billing.PortalURL(ctx, account)
}

// ApplyEvent verifies a payment provider event and applies the plan change it carries.
func (a *Accounts) ApplyEvent(ctx context.Context, header http.Header, body []byte) error {
	if a.billing == nil {
		return ErrPaymentsClosed
	}
	change, ok, err := a.billing.ParseEvent(header, body)
	if err != nil {
		return errors.Join(ErrInvalidBillingEvent, err)
	}
	if !ok {
		return nil
	}
	if _, known := domain.PlanByID(change.Plan); !known {
		return ErrInvalidBillingEvent
	}
	return a.store.ChangePlan(ctx, change)
}

// newAccessKey returns about 260 random bits, far beyond guessing.
func newAccessKey() string { return rand.Text() + rand.Text() }
