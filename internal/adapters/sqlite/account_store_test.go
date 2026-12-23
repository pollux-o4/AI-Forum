package sqlite

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"ai-forum/internal/domain"
)

var accountBase = time.Date(2026, 3, 1, 9, 0, 0, 0, time.UTC)

func newAccountStore(t *testing.T) *Store {
	t.Helper()
	s, err := Open(filepath.Join(t.TempDir(), "accounts.db"))
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = s.Close() })
	return s
}

func createTestAccount(t *testing.T, s *Store, id string, plan domain.PlanID) domain.Account {
	t.Helper()
	acc := domain.Account{ID: id, Plan: plan, Anchor: accountBase, CreatedAt: accountBase}
	if err := s.CreateAccount(t.Context(), acc, "hash-"+id); err != nil {
		t.Fatalf("create account %s: %v", id, err)
	}
	return acc
}

func TestData003ConcurrentReserveNeverExceedsLimit(t *testing.T) {
	t.Parallel()
	s := newAccountStore(t)
	acc := createTestAccount(t, s, "acct-race", domain.PlanFree)

	var succeeded, spent atomic.Int32
	var wg sync.WaitGroup
	for i := range 50 {
		wg.Go(func() {
			err := s.Reserve(t.Context(), domain.Reservation{
				AccountID: acc.ID, Ref: fmt.Sprintf("work-%d", i), Cost: 1, Limit: 10, Since: accountBase, At: accountBase,
			})
			switch {
			case err == nil:
				succeeded.Add(1)
			case errors.Is(err, domain.ErrAllowanceSpent):
				spent.Add(1)
			default:
				t.Errorf("reserve work-%d: %v", i, err)
			}
		})
	}
	wg.Wait()
	if succeeded.Load() != 10 || spent.Load() != 40 {
		t.Fatalf("want 10 succeeded and 40 spent, got %d and %d", succeeded.Load(), spent.Load())
	}
	if used, err := s.CreditsUsed(context.Background(), acc.ID, accountBase); err != nil || used != 10 {
		t.Fatalf("want 10 credits used, got %d (%v)", used, err)
	}
}

func TestData003SameRefIsChargedOnce(t *testing.T) {
	t.Parallel()
	s := newAccountStore(t)
	acc := createTestAccount(t, s, "acct-idem", domain.PlanPro)
	r := domain.Reservation{AccountID: acc.ID, Ref: "forum-1", Cost: 5, Limit: 200, Since: accountBase, At: accountBase}
	for range 2 {
		if err := s.Reserve(t.Context(), r); err != nil {
			t.Fatalf("reserve: %v", err)
		}
	}
	if used, _ := s.CreditsUsed(t.Context(), acc.ID, accountBase); used != 5 {
		t.Fatalf("same ref must cost once, got %d", used)
	}
}

func TestData003RefundFreesCredit(t *testing.T) {
	t.Parallel()
	s := newAccountStore(t)
	acc := createTestAccount(t, s, "acct-refund", domain.PlanFree)
	reserve := func(ref string) error {
		return s.Reserve(t.Context(), domain.Reservation{AccountID: acc.ID, Ref: ref, Cost: 1, Limit: 1, Since: accountBase, At: accountBase})
	}
	if err := reserve("a"); err != nil {
		t.Fatalf("first reserve: %v", err)
	}
	if err := reserve("b"); !errors.Is(err, domain.ErrAllowanceSpent) {
		t.Fatalf("want ErrAllowanceSpent, got %v", err)
	}
	if err := s.Refund(t.Context(), acc.ID, "a"); err != nil {
		t.Fatalf("refund: %v", err)
	}
	if err := reserve("b"); err != nil {
		t.Fatalf("reserve after refund: %v", err)
	}
}

func TestData003OldPlanEventIsIgnored(t *testing.T) {
	t.Parallel()
	s := newAccountStore(t)
	acc := createTestAccount(t, s, "acct-plan", domain.PlanFree)
	ctx := t.Context()

	// Whole-second stored time against a half-second event: string order would get this wrong.
	apply := func(plan domain.PlanID, at time.Time) {
		t.Helper()
		if err := s.ChangePlan(ctx, domain.PlanChange{AccountID: acc.ID, SubscriptionRef: "sub_1", Plan: plan, BillingRef: "cus_1", At: at}); err != nil {
			t.Fatalf("change plan: %v", err)
		}
	}
	planOf := func() domain.PlanID {
		t.Helper()
		got, err := s.AccountByID(ctx, acc.ID)
		if err != nil {
			t.Fatalf("account: %v", err)
		}
		return got.Plan
	}

	apply(domain.PlanLite, accountBase)
	apply(domain.PlanPro, accountBase.Add(500*time.Millisecond))
	if got := planOf(); got != domain.PlanPro {
		t.Fatalf("newer event must apply, got %s", got)
	}
	apply(domain.PlanFree, accountBase.Add(100*time.Millisecond))
	apply(domain.PlanLite, accountBase.Add(500*time.Millisecond))
	if got := planOf(); got != domain.PlanPro {
		t.Fatalf("older or equal event must be ignored, got %s", got)
	}
	if err := s.ChangePlan(ctx, domain.PlanChange{AccountID: "missing", Plan: domain.PlanLite, At: accountBase}); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("unknown account: want ErrNotFound, got %v", err)
	}
}

func TestData003FirstAccountAdoptsOwnerlessSessions(t *testing.T) {
	t.Parallel()
	s := newAccountStore(t)
	insertOwnerless := func(id string) {
		t.Helper()
		if _, err := s.db.Exec(`
INSERT INTO sessions (id, owner_id, schema_version, topic, blueprint_json, current_phase_index,
	current_stage, control_mode, status, created_at, updated_at, engine, venue_theme)
VALUES (?, '', '1', 'legacy', '{}', 0, 'opening', 'auto', 'draft', ?, ?, 'demo', 'hd2d_hall')`,
			id, formatTime(accountBase), formatTime(accountBase)); err != nil {
			t.Fatalf("insert session: %v", err)
		}
	}
	insertOwnerless("legacy-1")
	first := createTestAccount(t, s, "acct-first", domain.PlanFree)
	insertOwnerless("legacy-2")
	createTestAccount(t, s, "acct-second", domain.PlanFree)

	owners := map[string]string{}
	rows, err := s.db.Query(`SELECT id, owner_id FROM sessions`)
	if err != nil {
		t.Fatalf("query sessions: %v", err)
	}
	defer rows.Close()
	for rows.Next() {
		var id, owner string
		if err := rows.Scan(&id, &owner); err != nil {
			t.Fatalf("scan: %v", err)
		}
		owners[id] = owner
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("iterate sessions: %v", err)
	}
	if owners["legacy-1"] != first.ID {
		t.Fatalf("first account must adopt legacy-1, owner=%q", owners["legacy-1"])
	}
	if owners["legacy-2"] != "" {
		t.Fatalf("later accounts must not adopt, owner=%q", owners["legacy-2"])
	}
}

func TestData003FreePoolCapCountsOnlyFreeAccounts(t *testing.T) {
	t.Parallel()
	s := newAccountStore(t)
	free := createTestAccount(t, s, "acct-free", domain.PlanFree)
	paid := createTestAccount(t, s, "acct-paid", domain.PlanPro)
	pool := func(acc domain.Account, ref string, cost int) error {
		return s.Reserve(t.Context(), domain.Reservation{
			AccountID: acc.ID, Ref: ref, Cost: cost, Limit: 500, Since: accountBase, At: accountBase,
			PoolLimit: 2, PoolSince: accountBase.Add(-time.Hour),
		})
	}
	if err := pool(paid, "paid-1", 2); err != nil {
		t.Fatalf("paid use must not count against the free pool: %v", err)
	}
	if err := pool(free, "free-1", 1); err != nil {
		t.Fatalf("first free use: %v", err)
	}
	if err := pool(free, "free-2", 1); err != nil {
		t.Fatalf("second free use: %v", err)
	}
	if err := pool(free, "free-3", 1); !errors.Is(err, domain.ErrServiceBusy) {
		t.Fatalf("want ErrServiceBusy, got %v", err)
	}
}

func TestData003ListAnalysesNewestFirstAndCapped(t *testing.T) {
	t.Parallel()
	s := newAccountStore(t)
	acc := createTestAccount(t, s, "acct-history", domain.PlanFree)
	for i := range 51 {
		at := accountBase.Add(time.Duration(i) * 500 * time.Millisecond)
		if err := s.SaveAnalysis(t.Context(), domain.Analysis{
			ID: fmt.Sprintf("an-%02d", i), OwnerID: acc.ID, Decision: domain.Decision{Topic: fmt.Sprint(i)}, CreatedAt: at,
		}); err != nil {
			t.Fatalf("save analysis: %v", err)
		}
	}
	list, err := s.ListAnalyses(t.Context(), acc.ID)
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if len(list) != analysesPageSize || list[0].ID != "an-50" || list[len(list)-1].ID != "an-01" {
		t.Fatalf("want 50 newest first, got %d starting %s", len(list), list[0].ID)
	}
}

func TestData003EndingOneSubscriptionKeepsTheOther(t *testing.T) {
	t.Parallel()
	s := newAccountStore(t)
	acc := createTestAccount(t, s, "acct-two", domain.PlanFree)
	for i, step := range []struct {
		ref        string
		plan, want domain.PlanID
	}{
		{"sub_a", domain.PlanLite, domain.PlanLite},
		{"sub_b", domain.PlanPro, domain.PlanPro},
		{"sub_b", domain.PlanFree, domain.PlanLite},
		{"sub_a", domain.PlanFree, domain.PlanFree},
	} {
		if err := s.ChangePlan(t.Context(), domain.PlanChange{
			AccountID: acc.ID, SubscriptionRef: step.ref, Plan: step.plan, BillingRef: "cus", At: accountBase.Add(time.Duration(i) * time.Second),
		}); err != nil {
			t.Fatal(err)
		}
		got, err := s.AccountByID(t.Context(), acc.ID)
		if err != nil || got.Plan != step.want {
			t.Fatalf("step %d: want %s, got %s (%v)", i, step.want, got.Plan, err)
		}
	}
}

func TestForum006ModelCallsStopAtTheLimitAcrossSaves(t *testing.T) {
	t.Parallel()
	s := newAccountStore(t)
	session := sampleSession(accountBase)
	allowed := 0
	for range 5 {
		if err := s.SaveSession(t.Context(), session); err != nil { // 포럼을 저장해도 센 수는 남는다.
			t.Fatal(err)
		}
		ok, err := s.CountCall(t.Context(), session.ID, 3)
		if err != nil {
			t.Fatal(err)
		}
		if ok {
			allowed++
		}
	}
	if allowed != 3 {
		t.Fatalf("want 3 calls, got %d", allowed)
	}
}

func TestData001RecordsNeverMoveToAnotherForum(t *testing.T) {
	t.Parallel()
	s := newAccountStore(t)
	item := domain.QaBoardItem{
		ID: "qa-same", Kind: domain.QuestionDeeper, Prompt: "질문", Status: domain.QaStatusOpen, SchemaVersion: domain.SchemaVersion,
	}
	var errs []error
	for _, id := range []string{"mine", "theirs"} {
		session := sampleSession(accountBase)
		session.ID = id
		if err := s.SaveSession(t.Context(), session); err != nil {
			t.Fatal(err)
		}
		item.SessionID = id
		errs = append(errs, s.SaveQaItems(t.Context(), item))
	}
	if errs[0] != nil || errs[1] == nil {
		t.Fatalf("want only the second save refused, got %v", errs)
	}
	if _, err := s.GetQaItem(t.Context(), "mine", "qa-same"); err != nil {
		t.Fatalf("the first forum lost its question: %v", err)
	}
}
