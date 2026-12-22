package sqlite

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"ai-forum/internal/domain"

	sqlitelib "modernc.org/sqlite"
)

// SQLite extended result codes for primary-key and unique violations.
const (
	sqliteConstraintPrimaryKey = 1555
	sqliteConstraintUnique     = 2067
)

var _ domain.SeatStore = (*Store)(nil)

// SaveInvite stores the hash of a session's invitation, replacing the previous one (FORUM-005).
func (s *Store) SaveInvite(ctx context.Context, sessionID, inviteHash string, expires time.Time) error {
	_, err := s.db.ExecContext(ctx, `
INSERT INTO seat_invites (session_id, invite_hash, expires_unix) VALUES (?, ?, ?)
ON CONFLICT (session_id) DO UPDATE SET invite_hash = excluded.invite_hash, expires_unix = excluded.expires_unix`,
		sessionID, inviteHash, expires.Unix())
	if err != nil {
		return fmt.Errorf("save invite: %w", err)
	}
	return nil
}

// SessionByInvite returns the session of a live invitation; expired or unknown codes are ErrNotFound.
func (s *Store) SessionByInvite(ctx context.Context, inviteHash string, now time.Time) (string, error) {
	var sessionID string
	var expires int64
	err := s.db.QueryRowContext(ctx,
		`SELECT session_id, expires_unix FROM seat_invites WHERE invite_hash = ?`, inviteHash,
	).Scan(&sessionID, &expires)
	if errors.Is(err, sql.ErrNoRows) {
		return "", domain.ErrNotFound
	}
	if err != nil {
		return "", fmt.Errorf("query invite: %w", err)
	}
	if now.Unix() >= expires {
		return "", domain.ErrNotFound
	}
	return sessionID, nil
}

// TakeSeat records a guest on a seat. A seat or key that already exists is ErrSeatTaken.
func (s *Store) TakeSeat(ctx context.Context, seat domain.Seat) error {
	_, err := s.db.ExecContext(ctx, `
INSERT INTO seats (session_id, participant_id, guest_name, key_hash, created_at) VALUES (?, ?, ?, ?, ?)`,
		seat.SessionID, seat.ParticipantID, seat.GuestName, seat.KeyHash, formatTime(seat.CreatedAt))
	var sqliteErr *sqlitelib.Error
	if errors.As(err, &sqliteErr) {
		switch sqliteErr.Code() {
		case sqliteConstraintPrimaryKey, sqliteConstraintUnique:
			return domain.ErrSeatTaken
		}
	}
	if err != nil {
		return fmt.Errorf("take seat: %w", err)
	}
	return nil
}

// LeaveSeat frees the seat held by keyHash.
func (s *Store) LeaveSeat(ctx context.Context, keyHash string) error {
	res, err := s.db.ExecContext(ctx, `DELETE FROM seats WHERE key_hash = ?`, keyHash)
	if err != nil {
		return fmt.Errorf("leave seat: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return domain.ErrNotFound
	}
	return nil
}

// SeatByKey returns the seat held by keyHash, or ErrNotFound.
func (s *Store) SeatByKey(ctx context.Context, keyHash string) (domain.Seat, error) {
	row := s.db.QueryRowContext(ctx, `
SELECT session_id, participant_id, guest_name, key_hash, created_at FROM seats WHERE key_hash = ?`, keyHash)
	seat, err := scanSeat(row)
	if errors.Is(err, sql.ErrNoRows) {
		return domain.Seat{}, domain.ErrNotFound
	}
	return seat, err
}

// ListSeats returns the seats taken in a session in the order they were taken.
func (s *Store) ListSeats(ctx context.Context, sessionID string) ([]domain.Seat, error) {
	return queryAll(ctx, s.db, "seats", `
SELECT session_id, participant_id, guest_name, key_hash, created_at FROM seats
WHERE session_id = ? ORDER BY created_at, participant_id`, []any{sessionID},
		func(rows *sql.Rows) (domain.Seat, error) { return scanSeat(rows) })
}

type seatScanner interface {
	Scan(dest ...any) error
}

func scanSeat(row seatScanner) (domain.Seat, error) {
	var seat domain.Seat
	var created string
	if err := row.Scan(&seat.SessionID, &seat.ParticipantID, &seat.GuestName, &seat.KeyHash, &created); err != nil {
		return domain.Seat{}, err
	}
	at, err := parseTime(created)
	if err != nil {
		return domain.Seat{}, fmt.Errorf("parse seat time: %w", err)
	}
	seat.CreatedAt = at
	return seat, nil
}
