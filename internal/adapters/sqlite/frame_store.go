package sqlite

import (
	"context"
	"database/sql"
	"fmt"

	"ai-forum/internal/domain"
)

// SaveDiscussionFrame validates and upserts a DiscussionFrame.
func (s *Store) SaveDiscussionFrame(ctx context.Context, frame domain.DiscussionFrame) error {
	if err := frame.ValidateEnvelope(); err != nil {
		return fmt.Errorf("invalid discussion frame: %w", err)
	}
	return inTx(ctx, s.db, func(tx *sql.Tx) error {
		return saveDiscussionFrameTx(ctx, tx, frame)
	})
}

func saveDiscussionFrameTx(ctx context.Context, tx *sql.Tx, frame domain.DiscussionFrame) error {
	cq, err := marshalJSON(frame.CoreQuestions, "[]")
	if err != nil {
		return err
	}
	sr, err := marshalJSON(frame.ScopeAndRules, "[]")
	if err != nil {
		return err
	}
	st, err := marshalJSON(frame.Subtopics, "[]")
	if err != nil {
		return err
	}
	ta, err := marshalJSON(frame.TensionAxes, "[]")
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `
INSERT INTO discussion_frames (
	id, session_id, schema_version, framed_by,
	core_questions_json, scope_and_rules_json, subtopics_json, tension_axes_json, created_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(session_id) DO UPDATE SET
	id = excluded.id,
	schema_version = excluded.schema_version,
	framed_by = excluded.framed_by,
	core_questions_json = excluded.core_questions_json,
	scope_and_rules_json = excluded.scope_and_rules_json,
	subtopics_json = excluded.subtopics_json,
	tension_axes_json = excluded.tension_axes_json,
	created_at = excluded.created_at
`,
		frame.ID, frame.SessionID, frame.SchemaVersion, string(frame.FramedBy),
		cq, sr, st, ta, formatTime(frame.CreatedAt),
	)
	if err != nil {
		return fmt.Errorf("upsert discussion frame: %w", err)
	}
	return nil
}

func (s *Store) loadDiscussionFrame(ctx context.Context, sessionID string) (*domain.DiscussionFrame, error) {
	return queryOptional(ctx, s.db, "discussion frame", `
SELECT id, session_id, schema_version, framed_by,
       core_questions_json, scope_and_rules_json, subtopics_json, tension_axes_json, created_at
FROM discussion_frames WHERE session_id = ?
`, []any{sessionID}, func(row *sql.Row) (domain.DiscussionFrame, error) {
		var (
			f         domain.DiscussionFrame
			framedBy  string
			cq, sr    string
			st, ta    string
			createdAt string
		)
		if err := row.Scan(&f.ID, &f.SessionID, &f.SchemaVersion, &framedBy, &cq, &sr, &st, &ta, &createdAt); err != nil {
			return domain.DiscussionFrame{}, err
		}
		f.FramedBy = domain.FrameAuthor(framedBy)
		if err := unmarshalJSON(cq, &f.CoreQuestions); err != nil {
			return domain.DiscussionFrame{}, err
		}
		if err := unmarshalJSON(sr, &f.ScopeAndRules); err != nil {
			return domain.DiscussionFrame{}, err
		}
		if err := unmarshalJSON(st, &f.Subtopics); err != nil {
			return domain.DiscussionFrame{}, err
		}
		if err := unmarshalJSON(ta, &f.TensionAxes); err != nil {
			return domain.DiscussionFrame{}, err
		}
		var err error
		if f.CreatedAt, err = parseTime(createdAt); err != nil {
			return domain.DiscussionFrame{}, err
		}
		return f, nil
	})
}
