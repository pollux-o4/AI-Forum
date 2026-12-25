package sqlite

import (
	"context"
	"database/sql"
	"fmt"

	"ai-forum/internal/domain"
)

var _ domain.IdentityRemovalQueue = (*Store)(nil)

// PendingRemovals lists the identities whose accounts are gone, oldest first.
func (s *Store) PendingRemovals(ctx context.Context) ([]string, error) {
	return queryAll(ctx, s.db, "list identity removals",
		`SELECT subject FROM identity_removals ORDER BY rowid`, nil,
		func(rows *sql.Rows) (string, error) {
			var subject string
			return subject, rows.Scan(&subject)
		})
}

// StartRemoval reports false when the person signed in again meanwhile.
func (s *Store) StartRemoval(ctx context.Context, subject string) (bool, error) {
	res, err := s.db.ExecContext(ctx, `UPDATE identity_removals SET started = 1 WHERE subject = ?`, subject)
	if err != nil {
		return false, fmt.Errorf("start identity removal: %w", err)
	}
	n, err := res.RowsAffected()
	return n > 0, err
}

// FinishRemoval forgets the identity.
func (s *Store) FinishRemoval(ctx context.Context, subject string) error {
	if _, err := s.db.ExecContext(ctx, `DELETE FROM identity_removals WHERE subject = ?`, subject); err != nil {
		return fmt.Errorf("finish identity removal: %w", err)
	}
	return nil
}

// cancelRemoval keeps the identity of someone who came back, unless its removal has begun.
func cancelRemoval(ctx context.Context, tx *sql.Tx, subject string) error {
	if _, err := tx.ExecContext(ctx, `DELETE FROM identity_removals WHERE subject = ? AND started = 0`, subject); err != nil {
		return fmt.Errorf("cancel identity removal: %w", err)
	}
	var running bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM identity_removals WHERE subject = ?)`, subject).Scan(&running); err != nil {
		return fmt.Errorf("check identity removal: %w", err)
	}
	if running {
		return domain.ErrIdentityLeaving
	}
	return nil
}
