package app

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net/http"
	"strings"
	"testing"
	"testing/quick"
	"time"

	"ai-forum/internal/domain"
)

// accountMemStore is an in-memory AccountStore that records what the service asked it to keep.
type accountMemStore struct {
	accounts     map[string]domain.Account
	keys         map[string]string // key hash -> account id
	reservations []domain.Reservation
	used         int
}

func newAccountMemStore() *accountMemStore {
	return &accountMemStore{accounts: map[string]domain.Account{}, keys: map[string]string{}}
}

func (m *accountMemStore) CreateAccount(_ context.Context, acc domain.Account, keyHash string) error {
	m.accounts[acc.ID] = acc
	m.keys[keyHash] = acc.ID
	return nil
}

func (m *accountMemStore) AddKey(_ context.Context, accountID, keyHash string, _ time.Time) error {
	m.keys[keyHash] = accountID
	return nil
}

func (m *accountMemStore) AccountByID(_ context.Context, id string) (domain.Account, error) {
	acc, ok := m.accounts[id]
	if !ok {
		return domain.Account{}, domain.ErrNotFound
	}
	return acc, nil
}

func (m *accountMemStore) AccountByKey(_ context.Context, keyHash string) (domain.Account, error) {
	id, ok := m.keys[keyHash]
	if !ok {
		return domain.Account{}, domain.ErrNotFound
	}
	return m.accounts[id], nil
}

func (m *accountMemStore) ChangePlan(context.Context, domain.PlanChange) error { return nil }

func (m *accountMemStore) Reserve(_ context.Context, r domain.Reservation) error {
	m.reservations = append(m.reservations, r)
	return nil
}

func (m *accountMemStore) Refund(context.Context, string, string) error { return nil }

func (m *accountMemStore) CreditsUsed(context.Context, string, time.Time) (int, error) {
	return m.used, nil
}

func (m *accountMemStore) SaveAnalysis(context.Context, domain.Analysis) error { return nil }

func (m *accountMemStore) ListAnalyses(context.Context, string) ([]domain.Analysis, error) {
	return nil, nil
}

func (m *accountMemStore) DeleteAnalysis(context.Context, string, string) error {
	return domain.ErrNotFound
}

type fakeBilling struct {
	event domain.PlanChange
	ok    bool
	err   error
}

func (b fakeBilling) CheckoutURL(context.Context, domain.Account, domain.PlanID) (string, error) {
	return "https://pay.example/checkout", nil
}

func (b fakeBilling) PortalURL(context.Context, domain.Account) (string, error) {
	return "https://pay.example/portal", nil
}

func (b fakeBilling) ParseEvent(http.Header, []byte) (domain.PlanChange, bool, error) {
	return b.event, b.ok, b.err
}

var accountsEpoch = time.Date(2026, 3, 31, 10, 0, 0, 0, time.UTC)

func fixedClock(t time.Time) func() time.Time { return func() time.Time { return t } }

func TestData003KeyIsStoredOnlyAsHash(t *testing.T) {
	t.Parallel()
	store := newAccountMemStore()
	accounts := NewAccounts(store, nil, WithClock(fixedClock(accountsEpoch)))

	acc, key, err := accounts.Open(t.Context())
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	sum := sha256.Sum256([]byte(key))
	want := hex.EncodeToString(sum[:])
	for hash := range store.keys {
		if hash != want || strings.Contains(hash, key) {
			t.Fatalf("store must keep only the sha256 hex of the key, got %q", hash)
		}
	}
	got, err := accounts.Find(t.Context(), key)
	if err != nil || got.ID != acc.ID {
		t.Fatalf("find by key: %v, %+v", err, got)
	}
	if _, err := accounts.Find(t.Context(), ""); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("empty key: want ErrNotFound, got %v", err)
	}
	if _, err := accounts.Find(t.Context(), key+"x"); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("unknown key: want ErrNotFound, got %v", err)
	}
	second, err := accounts.NewKey(t.Context(), acc.ID)
	if err != nil || second == key {
		t.Fatalf("new key: %v", err)
	}
	if found, err := accounts.Find(t.Context(), second); err != nil || found.ID != acc.ID {
		t.Fatalf("second key must restore the account: %v", err)
	}
}

func TestForum006AllowanceLeftNeverNegative(t *testing.T) {
	t.Parallel()
	store := newAccountMemStore()
	store.used = 12 // spent more than the free plan gives, e.g. after a downgrade
	accounts := NewAccounts(store, nil, WithClock(fixedClock(accountsEpoch)))
	acc := domain.Account{ID: "a", Plan: domain.PlanFree, Anchor: accountsEpoch}

	allowance, err := accounts.Allowance(t.Context(), acc)
	if err != nil {
		t.Fatalf("allowance: %v", err)
	}
	if allowance.Left != 0 || allowance.Used != 12 {
		t.Fatalf("want left 0 used 12, got %+v", allowance)
	}
	if !allowance.ResetsAt.After(accountsEpoch) {
		t.Fatalf("reset must be in the future, got %s", allowance.ResetsAt)
	}
}

func TestForum006SpendUsesFreePoolOnlyForFreePlan(t *testing.T) {
	t.Parallel()
	store := newAccountMemStore()
	now := accountsEpoch.Add(5 * time.Hour)
	accounts := NewAccounts(store, nil, WithClock(fixedClock(now)), WithFreePool(40))
	store.accounts["free"] = domain.Account{ID: "free", Plan: domain.PlanFree, Anchor: accountsEpoch}
	store.accounts["paid"] = domain.Account{ID: "paid", Plan: domain.PlanPro, Anchor: accountsEpoch}

	if err := accounts.Spend(t.Context(), "free", "f-1", 1); err != nil {
		t.Fatalf("spend free: %v", err)
	}
	if err := accounts.Spend(t.Context(), "paid", "p-1", 5); err != nil {
		t.Fatalf("spend paid: %v", err)
	}
	free, paid := store.reservations[0], store.reservations[1]
	wantSince := time.Date(2026, 3, 31, 0, 0, 0, 0, time.UTC)
	if free.PoolLimit != 40 || !free.PoolSince.Equal(wantSince) {
		t.Fatalf("free plan must carry the pool cap from UTC midnight, got %+v", free)
	}
	if paid.PoolLimit != 0 {
		t.Fatalf("paid plan must not be capped by the free pool, got %+v", paid)
	}
	freePlan, _ := domain.PlanByID(domain.PlanFree)
	if free.Limit != freePlan.Credits {
		t.Fatalf("limit must come from the plan, got %d", free.Limit)
	}
}

func TestForum006CheckoutRejectsFreeAndClosedPayments(t *testing.T) {
	t.Parallel()
	acc := domain.Account{ID: "a", Plan: domain.PlanFree, Anchor: accountsEpoch}
	closed := NewAccounts(newAccountMemStore(), nil)
	open := NewAccounts(newAccountMemStore(), fakeBilling{})

	if _, err := open.CheckoutURL(t.Context(), acc, domain.PlanFree); !errors.Is(err, ErrInvalidPlan) {
		t.Fatalf("free plan: want ErrInvalidPlan, got %v", err)
	}
	if _, err := open.CheckoutURL(t.Context(), acc, "bogus"); !errors.Is(err, ErrInvalidPlan) {
		t.Fatalf("unknown plan: want ErrInvalidPlan, got %v", err)
	}
	if _, err := closed.CheckoutURL(t.Context(), acc, domain.PlanLite); !errors.Is(err, ErrPaymentsClosed) {
		t.Fatalf("closed: want ErrPaymentsClosed, got %v", err)
	}
	paid := domain.Account{ID: "a", Plan: domain.PlanLite, Anchor: accountsEpoch}
	if _, err := open.CheckoutURL(t.Context(), paid, domain.PlanPro); !errors.Is(err, ErrAlreadySubscribed) {
		t.Fatalf("second subscription: want ErrAlreadySubscribed, got %v", err)
	}
	if closed.CanBuy() || !open.CanBuy() {
		t.Fatal("CanBuy must follow the billing gateway")
	}
	if _, err := open.PortalURL(t.Context(), acc); !errors.Is(err, ErrNoBillingAccount) {
		t.Fatalf("portal without billing ref: want ErrNoBillingAccount, got %v", err)
	}
}

func TestForum006BillingEventsNeedVerifiedPaidPlans(t *testing.T) {
	t.Parallel()
	closed := NewAccounts(newAccountMemStore(), nil)
	if err := closed.ApplyEvent(t.Context(), nil, nil); !errors.Is(err, ErrPaymentsClosed) {
		t.Fatalf("closed: want ErrPaymentsClosed, got %v", err)
	}

	forged := NewAccounts(newAccountMemStore(), fakeBilling{err: errors.New("bad signature")})
	if err := forged.ApplyEvent(t.Context(), nil, nil); !errors.Is(err, ErrInvalidBillingEvent) {
		t.Fatalf("bad signature: want ErrInvalidBillingEvent, got %v", err)
	}

	unknown := NewAccounts(newAccountMemStore(), fakeBilling{ok: true, event: domain.PlanChange{AccountID: "a", Plan: "gold"}})
	if err := unknown.ApplyEvent(t.Context(), nil, nil); !errors.Is(err, ErrInvalidBillingEvent) {
		t.Fatalf("unknown plan: want ErrInvalidBillingEvent, got %v", err)
	}
}

// Every billing period contains now, and the next period starts exactly where this one ends.
func TestData003BillingPeriodContainsNowAndTiles(t *testing.T) {
	t.Parallel()
	prop := func(monthSeed uint16, daySeed uint8, clock uint32, offsetSeed int32) bool {
		year := 2020 + int(monthSeed)%10
		month := time.Month(1 + int(monthSeed/10)%12)
		lastDay := time.Date(year, month+1, 0, 0, 0, 0, 0, time.UTC).Day()
		day := min(1+int(daySeed)%31, lastDay) // anchors on 29 to 31 hit the end of short months
		anchor := time.Date(year, month, day, 0, 0, 0, 0, time.UTC).Add(time.Duration(clock%86400) * time.Second)
		now := anchor.Add(time.Duration(int64(offsetSeed)%(8*365*24*60)) * time.Minute)

		start, end := domain.BillingPeriod(anchor, now)
		if now.Before(start) || !now.Before(end) {
			return false
		}
		nextStart, _ := domain.BillingPeriod(anchor, end)
		return nextStart.Equal(end)
	}
	if err := quick.Check(prop, &quick.Config{MaxCount: 5000}); err != nil {
		t.Fatal(err)
	}
}

// AdoptIdentity is covered against the real store in forum_009_test.go.
func (*accountMemStore) AdoptIdentity(context.Context, string, domain.Identity, time.Time) (domain.Account, error) {
	return domain.Account{}, errors.New("not used here")
}
