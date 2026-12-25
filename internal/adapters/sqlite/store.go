package sqlite

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"time"

	"ai-forum/internal/domain"

	_ "modernc.org/sqlite"
)

// Store implements domain.ForumStore backed by Pure Go SQLite (modernc.org/sqlite).
type Store struct {
	db       *sql.DB
	stmts    readStmts
	timeline timelineCache
}

type readStmts struct {
	getSession          *sql.Stmt
	loadParticipants    *sql.Stmt
	sessionSpaces       *sql.Stmt
	loadDiscussionFrame *sql.Stmt
	loadIssueSummaries  *sql.Stmt
	listStageEvents     *sql.Stmt
	loadQaItems         *sql.Stmt
	loadQaComments      *sql.Stmt
	loadProceedings     *sql.Stmt
	listPosts           *sql.Stmt
}

func (rs *readStmts) prepare(db *sql.DB) error {
	ctx := context.Background()
	defs := []struct {
		dst   **sql.Stmt
		query string
	}{
		{&rs.getSession, `SELECT` + sessionSelectCols + ` FROM sessions WHERE id = ?`},
		{&rs.loadParticipants, `SELECT id, name, role, subtopic, perspective_domain, perspective_lens, perspective_stance, provocation_level FROM participants WHERE session_id = ? ORDER BY position ASC, id ASC`},
		{&rs.sessionSpaces, `SELECT id, topic, status, current_stage, venue_theme, updated_at FROM sessions WHERE owner_id = ? ORDER BY updated_at DESC, id ASC`},
		{&rs.loadDiscussionFrame, `SELECT id, session_id, schema_version, framed_by, core_questions_json, scope_and_rules_json, subtopics_json, tension_axes_json, created_at FROM discussion_frames WHERE session_id = ?`},
		{&rs.loadIssueSummaries, `SELECT id, schema_version, speaker_id, subtopic, summary, evidence_json, issues_json, created_at FROM issue_summaries WHERE session_id = ? ORDER BY created_at ASC, id ASC`},
		{&rs.listStageEvents, `SELECT id, schema_version, seq, phase_id, stage, speaker_id, speech_act, target_id, issue_id, summary, body, inner_thought, choreography_json, token_count, timestamp FROM stage_events WHERE session_id = ? AND seq > ? ORDER BY seq ASC`},
		{&rs.loadQaItems, `SELECT id, schema_version, issue_id, kind, prompt, upvotes, priority_score, merged_from_json, status, answer_json, created_at, updated_at FROM qa_items WHERE session_id = ?`},
		{&rs.loadQaComments, `SELECT qa_item_id, id, author_id, kind, body, created_at FROM qa_comments WHERE session_id = ? ORDER BY created_at ASC, id ASC`},
		{&rs.loadProceedings, `SELECT id, session_id, schema_version, topic, frame_json, key_evidence_json, issues_json, agreements_json, open_tradeoffs_json, top_qa_json, spinoff_seed_topics_json, decision_json, created_at FROM proceedings WHERE session_id = ?`},
		{&rs.listPosts, `SELECT post_json FROM room_posts WHERE room_id = ? ORDER BY seq`},
	}
	for _, d := range defs {
		stmt, err := db.PrepareContext(ctx, d.query) //nolint:sqlclosecheck // Store.Close에서 일괄 닫는다.
		if err != nil {
			rs.close()
			return fmt.Errorf("prepare read statement: %w", err)
		}
		*d.dst = stmt
	}
	return nil
}

func (rs *readStmts) close() {
	for _, stmt := range []*sql.Stmt{
		rs.getSession,
		rs.loadParticipants,
		rs.sessionSpaces,
		rs.loadDiscussionFrame,
		rs.loadIssueSummaries,
		rs.listStageEvents,
		rs.loadQaItems,
		rs.loadQaComments,
		rs.loadProceedings,
		rs.listPosts,
	} {
		if stmt != nil {
			_ = stmt.Close()
		}
	}
}

type execer interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}

// deleteOne runs a DELETE that names one row, or returns domain.ErrNotFound when there is none.
func deleteOne(ctx context.Context, db execer, query string, args ...any) error {
	res, err := db.ExecContext(ctx, query, args...)
	if err != nil {
		return fmt.Errorf("delete: %w", err)
	}
	if n, err := res.RowsAffected(); err != nil || n > 0 {
		return err
	}
	return domain.ErrNotFound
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
	if err := s.stmts.prepare(db); err != nil {
		_ = db.Close()
		return nil, err
	}
	return s, nil
}

// Close closes the underlying SQLite database handle.
func (s *Store) Close() error {
	s.stmts.close()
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
