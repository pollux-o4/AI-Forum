package sqlite

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"ai-forum/internal/domain"

	_ "modernc.org/sqlite"
)

// Store implements domain.ForumStore backed by Pure Go SQLite (modernc.org/sqlite).
type Store struct {
	db *sql.DB
}

var _ domain.ForumStore = (*Store)(nil)

// Open opens a SQLite database at dsn, configures pragmas, and runs migrations.
func Open(dsn string) (*Store, error) {
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("open sqlite %q: %w", dsn, err)
	}
	db.SetMaxOpenConns(1)

	pragmas := []string{
		"PRAGMA foreign_keys = ON;",
		"PRAGMA busy_timeout = 5000;",
	}
	if dsn != ":memory:" {
		pragmas = append(pragmas, "PRAGMA journal_mode = WAL;")
	}
	for _, p := range pragmas {
		if _, err := db.ExecContext(context.Background(), p); err != nil {
			_ = db.Close()
			return nil, fmt.Errorf("apply %s: %w", p, err)
		}
	}

	s := &Store{db: db}
	if err := s.Migrate(context.Background()); err != nil {
		_ = db.Close()
		return nil, err
	}
	return s, nil
}

// Close closes the underlying SQLite database handle.
func (s *Store) Close() error {
	return s.db.Close()
}

// LoadSessionSnapshot loads the full persisted state of a session.
func (s *Store) LoadSessionSnapshot(ctx context.Context, sessionID string) (domain.SessionSnapshot, error) {
	sess, err := s.GetSession(ctx, sessionID)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	frame, err := s.loadDiscussionFrame(ctx, sessionID)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	summaries, err := s.loadIssueSummaries(ctx, sessionID)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	events, err := s.ListStageEvents(ctx, sessionID, 0)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	qaItems, err := s.loadQaItems(ctx, sessionID)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	proceedings, err := s.loadProceedings(ctx, sessionID)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}

	sess.Frame = frame
	sess.Proceedings = proceedings
	return domain.SessionSnapshot{
		Session:        sess,
		Frame:          frame,
		IssueSummaries: summaries,
		StageEvents:    events,
		QaItems:        qaItems,
		Proceedings:    proceedings,
	}, nil
}

func inTx(ctx context.Context, db *sql.DB, fn func(*sql.Tx) error) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if err := fn(tx); err != nil {
		return err
	}
	return tx.Commit()
}

func queryAll[T any](ctx context.Context, db *sql.DB, op, query string, args []any, scan func(*sql.Rows) (T, error)) ([]T, error) {
	rows, err := db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("query %s: %w", op, err)
	}
	defer rows.Close()

	var out []T
	for rows.Next() {
		item, err := scan(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func queryOptional[T any](ctx context.Context, db *sql.DB, op, query string, args []any, scan func(*sql.Row) (T, error)) (*T, error) {
	item, err := scan(db.QueryRowContext(ctx, query, args...))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("query %s: %w", op, err)
	}
	return &item, nil
}

func formatTime(t time.Time) string {
	return t.UTC().Format(time.RFC3339Nano)
}

func parseTime(raw string) (time.Time, error) {
	if raw == "" {
		return time.Time{}, nil
	}
	return time.Parse(time.RFC3339Nano, raw)
}

func marshalJSON(v any, empty string) (string, error) {
	if v == nil {
		return empty, nil
	}
	b, err := json.Marshal(v)
	if err != nil {
		return "", err
	}
	if string(b) == "null" {
		return empty, nil
	}
	return string(b), nil
}

func unmarshalJSON(raw string, dst any) error {
	if raw == "" {
		return nil
	}
	return json.Unmarshal([]byte(raw), dst)
}
