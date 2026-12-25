package sqlite

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"ai-forum/internal/domain"

	sqlitelib "modernc.org/sqlite"
)

var _ domain.RoomStore = (*Store)(nil)

func (s *Store) CreateRoom(ctx context.Context, room domain.Room) error {
	_, err := s.db.ExecContext(ctx, `
INSERT INTO rooms (id, owner_id, title, auto, created_at)
VALUES (?, ?, ?, ?, ?)`,
		room.ID, room.OwnerID, room.Title, room.Auto, formatTime(room.CreatedAt),
	)
	if err != nil {
		return fmt.Errorf("create room: %w", err)
	}
	return nil
}

func (s *Store) RoomByID(ctx context.Context, roomID string) (domain.Room, error) {
	row := s.db.QueryRowContext(ctx, `
SELECT id, owner_id, title, auto, created_at FROM rooms WHERE id = ?`, roomID)
	room, err := scanRoom(row.Scan)
	if errors.Is(err, sql.ErrNoRows) {
		return domain.Room{}, domain.ErrNotFound
	}
	if err != nil {
		return domain.Room{}, fmt.Errorf("query room: %w", err)
	}
	return room, nil
}

// RoomsOf returns an account's rooms, newest first.
func (s *Store) RoomsOf(ctx context.Context, ownerID string) ([]domain.Room, error) {
	return queryAll(ctx, s.db, "rooms", `
SELECT id, owner_id, title, auto, created_at FROM rooms
WHERE owner_id = ? ORDER BY created_at DESC, id DESC`, []any{ownerID},
		func(rows *sql.Rows) (domain.Room, error) { return scanRoom(rows.Scan) })
}

// UpdateRoom saves the title and the auto setting.
func (s *Store) UpdateRoom(ctx context.Context, room domain.Room) error {
	res, err := s.db.ExecContext(ctx, `UPDATE rooms SET title = ?, auto = ? WHERE id = ?`, room.Title, room.Auto, room.ID)
	if err != nil {
		return fmt.Errorf("update room: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return domain.ErrNotFound
	}
	return nil
}

// DeleteRoom removes a room. The schema takes its posts and seats with it.
func (s *Store) DeleteRoom(ctx context.Context, roomID string) error {
	return deleteOne(ctx, s.db, `DELETE FROM rooms WHERE id = ?`, roomID)
}

// AppendPosts stores all posts in one transaction. A seq already taken returns domain.ErrPostConflict.
func (s *Store) AppendPosts(ctx context.Context, roomID string, posts ...domain.Post) error {
	if len(posts) == 0 {
		return nil
	}
	return inTx(ctx, s.db, func(tx *sql.Tx) error {
		stmt, err := tx.PrepareContext(ctx, `
INSERT INTO room_posts (room_id, seq, post_json) VALUES (?, ?, ?)`)
		if err != nil {
			return fmt.Errorf("prepare insert post: %w", err)
		}
		defer func() { _ = stmt.Close() }()

		for _, post := range posts {
			raw, err := json.Marshal(post)
			if err != nil {
				return fmt.Errorf("marshal post: %w", err)
			}
			_, err = stmt.ExecContext(ctx, roomID, post.Seq, string(raw))
			var sqliteErr *sqlitelib.Error
			if errors.As(err, &sqliteErr) {
				switch sqliteErr.Code() {
				case sqliteConstraintPrimaryKey, sqliteConstraintUnique:
					return domain.ErrPostConflict
				}
			}
			if err != nil {
				return fmt.Errorf("insert post: %w", err)
			}
		}
		return nil
	})
}

// ListPosts returns a room's log in sequence order.
func (s *Store) ListPosts(ctx context.Context, roomID string) ([]domain.Post, error) {
	rows, err := s.stmts.listPosts.QueryContext(ctx, roomID)
	if err != nil {
		return nil, fmt.Errorf("query room posts: %w", err)
	}
	defer rows.Close()
	var (
		out  []domain.Post
		raw  string
		post domain.Post
	)
	for rows.Next() {
		if err := rows.Scan(&raw); err != nil {
			return nil, fmt.Errorf("scan post: %w", err)
		}
		post = domain.Post{}
		if err := json.Unmarshal([]byte(raw), &post); err != nil {
			return nil, fmt.Errorf("unmarshal post: %w", err)
		}
		out = append(out, post)
	}
	return out, rows.Err()
}

// PostAt returns one post with its full text.
func (s *Store) PostAt(ctx context.Context, roomID string, seq int64) (domain.Post, error) {
	return scanPost(s.db.QueryRowContext(ctx, `
SELECT post_json FROM room_posts WHERE room_id = ? AND seq = ?`, roomID, seq))
}

func scanPost(row interface{ Scan(...any) error }) (domain.Post, error) {
	var raw string
	if err := row.Scan(&raw); errors.Is(err, sql.ErrNoRows) {
		return domain.Post{}, domain.ErrNotFound
	} else if err != nil {
		return domain.Post{}, fmt.Errorf("scan post: %w", err)
	}
	var post domain.Post
	if err := json.Unmarshal([]byte(raw), &post); err != nil {
		return domain.Post{}, fmt.Errorf("unmarshal post: %w", err)
	}
	return post, nil
}

// SaveRoomSeat adds the seat or replaces its key, clearing read progress and timestamps.
func (s *Store) SaveRoomSeat(ctx context.Context, seat domain.RoomSeat) error {
	_, err := s.db.ExecContext(ctx, `
INSERT INTO room_seats (room_id, ai_id, key_hash, read_seq, read_at, seen_at)
VALUES (?, ?, ?, 0, '', '')
ON CONFLICT (room_id, ai_id) DO UPDATE SET
	key_hash = excluded.key_hash,
	read_seq = 0,
	read_at = '',
	seen_at = ''`,
		seat.RoomID, seat.AIID, seat.KeyHash)
	if err != nil {
		return fmt.Errorf("save room seat: %w", err)
	}
	return nil
}

func (s *Store) DropRoomSeat(ctx context.Context, roomID, aiID string) error {
	if _, err := s.db.ExecContext(ctx, `DELETE FROM room_seats WHERE room_id = ? AND ai_id = ?`, roomID, aiID); err != nil {
		return fmt.Errorf("drop room seat: %w", err)
	}
	return nil
}

func (s *Store) RoomSeatByKey(ctx context.Context, keyHash string) (domain.RoomSeat, error) {
	row := s.db.QueryRowContext(ctx, `
SELECT room_id, ai_id, key_hash, read_seq, read_at, seen_at FROM room_seats WHERE key_hash = ?`, keyHash)
	seat, err := scanRoomSeat(row.Scan)
	if errors.Is(err, sql.ErrNoRows) {
		return domain.RoomSeat{}, domain.ErrNotFound
	}
	if err != nil {
		return domain.RoomSeat{}, fmt.Errorf("query room seat by key: %w", err)
	}
	return seat, nil
}

func (s *Store) ListRoomSeats(ctx context.Context, roomID string) ([]domain.RoomSeat, error) {
	return queryAll(ctx, s.db, "room seats", `
SELECT room_id, ai_id, key_hash, read_seq, read_at, seen_at FROM room_seats
WHERE room_id = ? ORDER BY ai_id`, []any{roomID},
		func(rows *sql.Rows) (domain.RoomSeat, error) { return scanRoomSeat(rows.Scan) })
}

// TouchRoomSeat updates only read progress and visit timestamps.
func (s *Store) TouchRoomSeat(ctx context.Context, seat domain.RoomSeat) error {
	res, err := s.db.ExecContext(ctx, `
UPDATE room_seats SET read_seq = ?, read_at = ?, seen_at = ?
WHERE room_id = ? AND ai_id = ?`,
		seat.ReadSeq, formatOptionalTime(seat.ReadAt), formatOptionalTime(seat.SeenAt),
		seat.RoomID, seat.AIID)
	if err != nil {
		return fmt.Errorf("touch room seat: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func scanRoom(scan func(...any) error) (domain.Room, error) {
	var (
		room    domain.Room
		created string
	)
	if err := scan(&room.ID, &room.OwnerID, &room.Title, &room.Auto, &created); err != nil {
		return domain.Room{}, err
	}
	at, err := parseTime(created)
	if err != nil {
		return domain.Room{}, fmt.Errorf("parse room created_at: %w", err)
	}
	room.CreatedAt = at
	return room, nil
}

func scanRoomSeat(scan func(...any) error) (domain.RoomSeat, error) {
	var (
		seat           domain.RoomSeat
		readAt, seenAt string
	)
	if err := scan(&seat.RoomID, &seat.AIID, &seat.KeyHash, &seat.ReadSeq, &readAt, &seenAt); err != nil {
		return domain.RoomSeat{}, err
	}
	var err error
	if seat.ReadAt, err = parseTime(readAt); err != nil {
		return domain.RoomSeat{}, fmt.Errorf("parse room seat read_at: %w", err)
	}
	if seat.SeenAt, err = parseTime(seenAt); err != nil {
		return domain.RoomSeat{}, fmt.Errorf("parse room seat seen_at: %w", err)
	}
	return seat, nil
}

func formatOptionalTime(t time.Time) string {
	if t.IsZero() {
		return ""
	}
	return formatTime(t)
}
