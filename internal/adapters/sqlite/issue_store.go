package sqlite

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"ai-forum/internal/domain"
)

// SaveIssueSummary validates and upserts an IssueSummary.
func (s *Store) SaveIssueSummary(ctx context.Context, summary domain.IssueSummary) error {
	if err := summary.Validate(); err != nil {
		return fmt.Errorf("invalid issue summary: %w", err)
	}
	evJSON, err := marshalJSON(summary.Evidence, "[]")
	if err != nil {
		return err
	}
	issJSON, err := marshalJSON(summary.Issues, "[]")
	if err != nil {
		return err
	}
	res, err := s.db.ExecContext(ctx, `
INSERT INTO issue_summaries (
	id, session_id, schema_version, speaker_id, subtopic, summary, evidence_json, issues_json, created_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
	schema_version = excluded.schema_version,
	speaker_id = excluded.speaker_id,
	subtopic = excluded.subtopic,
	summary = excluded.summary,
	evidence_json = excluded.evidence_json,
	issues_json = excluded.issues_json,
	created_at = excluded.created_at
WHERE session_id = excluded.session_id
`,
		summary.ID, summary.SessionID, summary.SchemaVersion, summary.SpeakerID,
		summary.Subtopic, summary.Summary, evJSON, issJSON, formatTime(summary.CreatedAt),
	)
	if err := savedInForum(res, err); err != nil {
		return fmt.Errorf("upsert issue summary: %w", err)
	}
	return nil
}

func (s *Store) loadIssueSummaries(ctx context.Context, sessionID string) ([]domain.IssueSummary, error) {
	return queryAll(ctx, s.db, "issue summaries", `
SELECT id, session_id, schema_version, speaker_id, subtopic, summary, evidence_json, issues_json, created_at
FROM issue_summaries
WHERE session_id = ?
ORDER BY created_at ASC, id ASC
`, []any{sessionID}, func(rows *sql.Rows) (domain.IssueSummary, error) {
		var (
			sum       domain.IssueSummary
			evJSON    string
			issJSON   string
			createdAt string
		)
		if err := rows.Scan(
			&sum.ID, &sum.SessionID, &sum.SchemaVersion, &sum.SpeakerID,
			&sum.Subtopic, &sum.Summary, &evJSON, &issJSON, &createdAt,
		); err != nil {
			return domain.IssueSummary{}, err
		}
		if err := unmarshalJSON(evJSON, &sum.Evidence); err != nil {
			return domain.IssueSummary{}, err
		}
		if err := unmarshalJSON(issJSON, &sum.Issues); err != nil {
			return domain.IssueSummary{}, err
		}
		var err error
		if sum.CreatedAt, err = parseTime(createdAt); err != nil {
			return domain.IssueSummary{}, err
		}
		return sum, nil
	})
}

// savedInForum refuses an upsert whose id already belongs to another forum. Overwriting it would
// move that forum's record here.
func savedInForum(res sql.Result, err error) error {
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err != nil || n == 0 {
		return errors.Join(errors.New("id belongs to another forum"), err)
	}
	return nil
}
