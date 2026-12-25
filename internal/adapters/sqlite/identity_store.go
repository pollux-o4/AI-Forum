package sqlite

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"ai-forum/internal/domain"
)

// AdoptIdentity binds id to currentID, creates a new account if currentID already belongs to someone else,
// or switches to the existing owner of id (moving free identity-less work over).
func (s *Store) AdoptIdentity(ctx context.Context, currentID string, id domain.Identity, at time.Time) (domain.Account, error) {
	var result domain.Account
	err := inTx(ctx, s.db, func(tx *sql.Tx) error {
		if err := cancelRemoval(ctx, tx, id.Subject); err != nil {
			return err
		}
		var ownerID string
		err := tx.QueryRowContext(ctx, `SELECT account_id FROM identities WHERE subject = ?`, id.Subject).Scan(&ownerID)
		if errors.Is(err, sql.ErrNoRows) {
			targetID, err := s.bindNewIdentity(ctx, tx, currentID, id, at)
			if err != nil {
				return err
			}
			result, err = accountByIDTx(ctx, tx, targetID)
			return err
		}
		if err != nil {
			return fmt.Errorf("query identity: %w", err)
		}

		if ownerID == currentID {
			if _, err := tx.ExecContext(ctx, `UPDATE identities SET email = ? WHERE subject = ?`, id.Email, id.Subject); err != nil {
				return fmt.Errorf("update identity email: %w", err)
			}
			result, err = accountByIDTx(ctx, tx, currentID)
			return err
		}

		if err := moveUnkeptFreeWork(ctx, tx, currentID, ownerID); err != nil {
			return err
		}
		result, err = accountByIDTx(ctx, tx, ownerID)
		return err
	})
	if err != nil {
		return domain.Account{}, err
	}
	return result, nil
}

func (s *Store) bindNewIdentity(ctx context.Context, tx *sql.Tx, currentID string, id domain.Identity, at time.Time) (string, error) {
	var hasIdentity bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM identities WHERE account_id = ?)`, currentID).Scan(&hasIdentity); err != nil {
		return "", fmt.Errorf("check current account identity: %w", err)
	}
	targetID := currentID
	if hasIdentity {
		// Current account belongs to another person; open a separate free account instead of mixing them.
		targetID = "acct-" + rand.Text()
		if _, err := tx.ExecContext(ctx, `
INSERT INTO accounts (id, plan, anchor, billing_ref, created_at)
VALUES (?, ?, ?, '', ?)`,
			targetID, string(domain.PlanFree), formatTime(at), formatTime(at)); err != nil {
			return "", fmt.Errorf("create account for identity: %w", err)
		}
	}
	if _, err := tx.ExecContext(ctx, `
INSERT INTO identities (subject, account_id, email, created_at)
VALUES (?, ?, ?, ?)`,
		id.Subject, targetID, id.Email, formatTime(at)); err != nil {
		return "", fmt.Errorf("insert identity: %w", err)
	}
	return targetID, nil
}

func moveUnkeptFreeWork(ctx context.Context, tx *sql.Tx, fromID, toID string) error {
	var plan string
	var hasIdentity bool
	err := tx.QueryRowContext(ctx, `
SELECT a.plan, EXISTS (SELECT 1 FROM identities i WHERE i.account_id = a.id)
FROM accounts a WHERE a.id = ?`, fromID).Scan(&plan, &hasIdentity)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("check current account: %w", err)
	}
	if domain.PlanID(plan) != domain.PlanFree || hasIdentity {
		return nil
	}
	for _, table := range []string{"sessions", "rooms", "analyses"} {
		if _, err := tx.ExecContext(ctx, fmt.Sprintf(`UPDATE %s SET owner_id = ? WHERE owner_id = ?`, table), toID, fromID); err != nil {
			return fmt.Errorf("move %s owner: %w", table, err)
		}
	}
	return nil
}

func accountByIDTx(ctx context.Context, tx *sql.Tx, accountID string) (domain.Account, error) {
	row := tx.QueryRowContext(ctx, `SELECT `+accountSelectCols+` FROM accounts a WHERE a.id = ?`, accountID)
	acc, err := scanAccount(row.Scan)
	if errors.Is(err, sql.ErrNoRows) {
		return domain.Account{}, domain.ErrNotFound
	}
	if err != nil {
		return domain.Account{}, fmt.Errorf("query account: %w", err)
	}
	return acc, nil
}
