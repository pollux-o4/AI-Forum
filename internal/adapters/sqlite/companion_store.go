package sqlite

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"ai-forum/internal/domain"
)

var _ domain.CompanionStore = (*Store)(nil)

func (s *Store) CreateCompanion(ctx context.Context, c domain.Companion) error {
	_, err := s.db.ExecContext(ctx, `
INSERT INTO companions (id, owner_id, name, app, key_hash, seen_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		c.ID, c.OwnerID, c.Name, c.App, c.KeyHash, formatOptionalTime(c.SeenAt), formatTime(c.CreatedAt))
	if err != nil {
		return fmt.Errorf("create companion: %w", err)
	}
	return nil
}

const selectCompanion = `
SELECT id, owner_id, name, app, key_hash, seen_at, every_s, created_at,
	(SELECT COUNT(*) FROM room_seats WHERE companion_id = companions.id)
FROM companions `

func (s *Store) CompanionsOf(ctx context.Context, ownerID string) ([]domain.Companion, error) {
	return queryAll(ctx, s.db, "companions", selectCompanion+`WHERE owner_id = ? ORDER BY created_at, id`, []any{ownerID},
		func(rows *sql.Rows) (domain.Companion, error) { return scanCompanion(rows.Scan) })
}

func (s *Store) CompanionByKey(ctx context.Context, keyHash string) (domain.Companion, error) {
	c, err := scanCompanion(s.db.QueryRowContext(ctx, selectCompanion+`WHERE key_hash = ?`, keyHash).Scan)
	if errors.Is(err, sql.ErrNoRows) {
		return domain.Companion{}, domain.ErrNotFound
	}
	return c, err
}

func (s *Store) SetCompanionKey(ctx context.Context, id, keyHash string) error {
	return s.updateCompanion(ctx, `UPDATE companions SET key_hash = ?, seen_at = '', every_s = 0 WHERE id = ?`, keyHash, id)
}

func (s *Store) TouchCompanion(ctx context.Context, id string, seenAt time.Time, every int) error {
	return s.updateCompanion(ctx, `UPDATE companions SET seen_at = ?, every_s = ? WHERE id = ?`, formatTime(seenAt), every, id)
}

func (s *Store) DeleteCompanion(ctx context.Context, id string) error {
	return deleteOne(ctx, s.db, `DELETE FROM companions WHERE id = ?`, id)
}

func (s *Store) updateCompanion(ctx context.Context, query string, args ...any) error {
	res, err := s.db.ExecContext(ctx, query, args...)
	if err != nil {
		return fmt.Errorf("update companion: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func scanCompanion(scan func(...any) error) (domain.Companion, error) {
	var (
		c             domain.Companion
		seen, created string
	)
	err := scan(&c.ID, &c.OwnerID, &c.Name, &c.App, &c.KeyHash, &seen, &c.Every, &created, &c.Rooms)
	if err != nil {
		return c, err
	}
	if c.SeenAt, err = parseTime(seen); err != nil {
		return c, fmt.Errorf("parse companion seen_at: %w", err)
	}
	if c.CreatedAt, err = parseTime(created); err != nil {
		return c, fmt.Errorf("parse companion created_at: %w", err)
	}
	return c, nil
}
