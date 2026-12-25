package sqlite

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"ai-forum/internal/domain"
)

// analysesPageSize bounds the history a user sees; older analyses stay stored.
const analysesPageSize = 50

// analysisTimeLayout has fixed width so that string order equals time order.
const analysisTimeLayout = "2006-01-02T15:04:05.000000000Z"

var _ domain.AccountStore = (*Store)(nil)

func (s *Store) CreateAccount(ctx context.Context, account domain.Account, keyHash string) error {
	return inTx(ctx, s.db, func(tx *sql.Tx) error {
		var existing int
		if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM accounts`).Scan(&existing); err != nil {
			return fmt.Errorf("count accounts: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `
INSERT INTO accounts (id, plan, anchor, billing_ref, created_at)
VALUES (?, ?, ?, ?, ?)`,
			account.ID, string(account.Plan), formatTime(account.Anchor), account.BillingRef,
			formatTime(account.CreatedAt),
		); err != nil {
			return fmt.Errorf("insert account: %w", err)
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO account_keys (key_hash, account_id, created_at) VALUES (?, ?, ?)`,
			keyHash, account.ID, formatTime(account.CreatedAt),
		); err != nil {
			return fmt.Errorf("insert account key: %w", err)
		}
		if existing == 0 {
			// Forums made before accounts existed have no owner; the first account takes them over.
			if _, err := tx.ExecContext(ctx, `UPDATE sessions SET owner_id = ? WHERE owner_id = ''`, account.ID); err != nil {
				return fmt.Errorf("adopt ownerless sessions: %w", err)
			}
		}
		return nil
	})
}

func (s *Store) AddKey(ctx context.Context, accountID, keyHash string, at time.Time) error {
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO account_keys (key_hash, account_id, created_at) VALUES (?, ?, ?)`,
		keyHash, accountID, formatTime(at))
	if err != nil {
		return fmt.Errorf("insert account key: %w", err)
	}
	return nil
}

const accountSelectCols = `a.id, a.plan, a.anchor, a.billing_ref, a.created_at,
	EXISTS (SELECT 1 FROM identities i WHERE i.account_id = a.id),
	COALESCE((SELECT i.email FROM identities i WHERE i.account_id = a.id ORDER BY i.created_at, i.subject LIMIT 1), '')`

func scanAccount(scan func(...any) error) (domain.Account, error) {
	var (
		acc              domain.Account
		plan, anchor, at string
	)
	if err := scan(&acc.ID, &plan, &anchor, &acc.BillingRef, &at, &acc.Kept, &acc.Email); err != nil {
		return domain.Account{}, err
	}
	var err error
	acc.Plan = domain.PlanID(plan)
	if acc.Anchor, err = parseTime(anchor); err != nil {
		return domain.Account{}, fmt.Errorf("parse account anchor: %w", err)
	}
	if acc.CreatedAt, err = parseTime(at); err != nil {
		return domain.Account{}, fmt.Errorf("parse account created_at: %w", err)
	}
	return acc, nil
}

func (s *Store) AccountByID(ctx context.Context, accountID string) (domain.Account, error) {
	row := s.db.QueryRowContext(ctx, `SELECT `+accountSelectCols+` FROM accounts a WHERE a.id = ?`, accountID)
	acc, err := scanAccount(row.Scan)
	if errors.Is(err, sql.ErrNoRows) {
		return domain.Account{}, domain.ErrNotFound
	}
	if err != nil {
		return domain.Account{}, fmt.Errorf("query account: %w", err)
	}
	return acc, nil
}

func (s *Store) AccountByKey(ctx context.Context, keyHash string) (domain.Account, error) {
	row := s.db.QueryRowContext(ctx, `
SELECT `+accountSelectCols+`
FROM account_keys k JOIN accounts a ON a.id = k.account_id
WHERE k.key_hash = ?`, keyHash)
	acc, err := scanAccount(row.Scan)
	if errors.Is(err, sql.ErrNoRows) {
		return domain.Account{}, domain.ErrNotFound
	}
	if err != nil {
		return domain.Account{}, fmt.Errorf("query account by key: %w", err)
	}
	return acc, nil
}

// ChangePlan keeps the ledger: only the plan, and so the limit, changes.
func (s *Store) ChangePlan(ctx context.Context, change domain.PlanChange) error {
	return inTx(ctx, s.db, func(tx *sql.Tx) error {
		var known int
		err := tx.QueryRowContext(ctx, `SELECT 1 FROM accounts WHERE id = ?`, change.AccountID).Scan(&known)
		if errors.Is(err, sql.ErrNoRows) {
			return domain.ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("query account: %w", err)
		}
		// An older or repeated event leaves the row alone.
		if _, err := tx.ExecContext(ctx, `
INSERT INTO subscriptions (ref, account_id, plan, billing_ref, event_at_us) VALUES (?, ?, ?, ?, ?)
ON CONFLICT(ref) DO UPDATE SET
	plan = excluded.plan, billing_ref = excluded.billing_ref, event_at_us = excluded.event_at_us
WHERE excluded.event_at_us > subscriptions.event_at_us AND excluded.account_id = subscriptions.account_id`,
			change.SubscriptionRef, change.AccountID, string(change.Plan), change.BillingRef, change.At.UnixMicro(),
		); err != nil {
			return fmt.Errorf("save subscription: %w", err)
		}
		return applyBestPlan(ctx, tx, change.AccountID)
	})
}

// applyBestPlan derives the account's plan, so ending one of two subscriptions keeps the other.
func applyBestPlan(ctx context.Context, tx *sql.Tx, accountID string) error {
	for _, plan := range slices.Backward(domain.Plans()) {
		var billingRef string
		err := tx.QueryRowContext(ctx, `
SELECT billing_ref FROM subscriptions WHERE account_id = ? AND plan = ?
ORDER BY event_at_us DESC LIMIT 1`, accountID, string(plan.ID)).Scan(&billingRef)
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			return fmt.Errorf("query subscriptions: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `
UPDATE accounts SET plan = ?, billing_ref = COALESCE(NULLIF(?, ''), billing_ref) WHERE id = ?`,
			string(plan.ID), billingRef, accountID,
		); err != nil {
			return fmt.Errorf("update plan: %w", err)
		}
		return nil
	}
	return nil
}

// Reserve records cost in the ledger in one transaction, so concurrent requests cannot overspend.
func (s *Store) Reserve(ctx context.Context, r domain.Reservation) error {
	return inTx(ctx, s.db, func(tx *sql.Tx) error {
		var exists int
		err := tx.QueryRowContext(ctx,
			`SELECT 1 FROM credit_ledger WHERE account_id = ? AND ref = ?`, r.AccountID, r.Ref,
		).Scan(&exists)
		if err == nil {
			return nil
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return fmt.Errorf("check reservation: %w", err)
		}

		used, err := sumCredits(ctx, tx,
			`SELECT COALESCE(SUM(cost), 0) FROM credit_ledger WHERE account_id = ? AND at_unix >= ?`,
			r.AccountID, r.Since.Unix())
		if err != nil {
			return err
		}
		if used+r.Cost > r.Limit {
			return domain.ErrAllowanceSpent
		}
		if r.PoolLimit > 0 {
			pool, err := sumCredits(ctx, tx, `
SELECT COALESCE(SUM(l.cost), 0)
FROM credit_ledger l JOIN accounts a ON a.id = l.account_id
WHERE a.plan = ? AND l.at_unix >= ?`, string(domain.PlanFree), r.PoolSince.Unix())
			if err != nil {
				return err
			}
			if pool+r.Cost > r.PoolLimit {
				return domain.ErrServiceBusy
			}
		}

		if _, err := tx.ExecContext(ctx,
			`INSERT INTO credit_ledger (account_id, ref, cost, at_unix) VALUES (?, ?, ?, ?)`,
			r.AccountID, r.Ref, r.Cost, r.At.Unix(),
		); err != nil {
			return fmt.Errorf("insert reservation: %w", err)
		}
		return nil
	})
}

func sumCredits(ctx context.Context, tx *sql.Tx, query string, args ...any) (int, error) {
	var total int
	if err := tx.QueryRowContext(ctx, query, args...).Scan(&total); err != nil {
		return 0, fmt.Errorf("sum credits: %w", err)
	}
	return total, nil
}

// Refund frees the credits of ref. Refunding an unknown ref is a no-op.
func (s *Store) Refund(ctx context.Context, accountID, ref string) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM credit_ledger WHERE account_id = ? AND ref = ?`, accountID, ref)
	if err != nil {
		return fmt.Errorf("refund: %w", err)
	}
	return nil
}

func (s *Store) CreditsUsed(ctx context.Context, accountID string, since time.Time) (int, error) {
	var total int
	err := s.db.QueryRowContext(ctx,
		`SELECT COALESCE(SUM(cost), 0) FROM credit_ledger WHERE account_id = ? AND at_unix >= ?`,
		accountID, since.Unix(),
	).Scan(&total)
	if err != nil {
		return 0, fmt.Errorf("sum credits used: %w", err)
	}
	return total, nil
}

func (s *Store) SaveAnalysis(ctx context.Context, analysis domain.Analysis) error {
	decision, err := json.Marshal(analysis.Decision)
	if err != nil {
		return fmt.Errorf("marshal decision: %w", err)
	}
	_, err = s.db.ExecContext(ctx, `
INSERT INTO analyses (id, owner_id, decision_json, created_at) VALUES (?, ?, ?, ?)`,
		analysis.ID, analysis.OwnerID, string(decision), analysis.CreatedAt.UTC().Format(analysisTimeLayout),
	)
	if err != nil {
		return fmt.Errorf("insert analysis: %w", err)
	}
	return nil
}

// ListAnalyses returns the owner's latest analyses, newest first.
func (s *Store) ListAnalyses(ctx context.Context, ownerID string) ([]domain.Analysis, error) {
	return queryAll(ctx, s.db, "analyses", `
SELECT id, owner_id, decision_json, created_at
FROM analyses WHERE owner_id = ?
ORDER BY created_at DESC, id DESC LIMIT ?`,
		[]any{ownerID, analysesPageSize},
		func(rows *sql.Rows) (domain.Analysis, error) {
			var (
				a          domain.Analysis
				decision   string
				createdRaw string
			)
			if err := rows.Scan(&a.ID, &a.OwnerID, &decision, &createdRaw); err != nil {
				return domain.Analysis{}, fmt.Errorf("scan analysis: %w", err)
			}
			if err := json.Unmarshal([]byte(decision), &a.Decision); err != nil {
				return domain.Analysis{}, fmt.Errorf("unmarshal decision: %w", err)
			}
			created, err := parseTime(createdRaw)
			if err != nil {
				return domain.Analysis{}, fmt.Errorf("parse analysis created_at: %w", err)
			}
			a.CreatedAt = created
			return a, nil
		})
}

// DeleteAnalysis removes an analysis owned by ownerID, or returns domain.ErrNotFound.
func (s *Store) DeleteAnalysis(ctx context.Context, ownerID, id string) error {
	return deleteOne(ctx, s.db, `DELETE FROM analyses WHERE id = ? AND owner_id = ?`, id, ownerID)
}

// spentByDeleted owns the credits of deleted accounts: how much was spent, no longer by whom.
const spentByDeleted = "acct-deleted"

// DeleteAccount removes the account, or returns domain.ErrNotFound. The schema takes what belongs to
// the account; forums are older than accounts and have no such rule, so they are named here.
func (s *Store) DeleteAccount(ctx context.Context, accountID string) error {
	var forums []string
	err := inTx(ctx, s.db, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, `
INSERT INTO accounts (id, plan, anchor, billing_ref, created_at)
SELECT ?, ?, anchor, '', created_at FROM accounts WHERE id = ?
ON CONFLICT (id) DO NOTHING`, spentByDeleted, string(domain.PlanFree), accountID); err != nil {
			return fmt.Errorf("open account for spent credits: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE credit_ledger SET account_id = ? WHERE account_id = ?`, spentByDeleted, accountID); err != nil {
			return fmt.Errorf("keep spent credits: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO identity_removals (subject) SELECT subject FROM identities WHERE account_id = ?`, accountID); err != nil {
			return fmt.Errorf("queue identity removal: %w", err)
		}
		rows, err := tx.QueryContext(ctx, `DELETE FROM sessions WHERE owner_id = ? RETURNING id`, accountID)
		if err != nil {
			return fmt.Errorf("delete forums: %w", err)
		}
		defer func() { _ = rows.Close() }()
		for rows.Next() {
			var id string
			if err := rows.Scan(&id); err != nil {
				return fmt.Errorf("scan deleted forum: %w", err)
			}
			forums = append(forums, id)
		}
		if err := rows.Err(); err != nil {
			return fmt.Errorf("delete forums: %w", err)
		}
		return deleteOne(ctx, tx, `DELETE FROM accounts WHERE id = ?`, accountID)
	})
	if err != nil {
		return err
	}
	for _, id := range forums {
		s.timeline.delete(id)
	}
	return nil
}
