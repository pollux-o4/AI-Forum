package sqlite

import (
	"context"
	"database/sql"
	"fmt"

	"ai-forum/internal/domain"
)

// SaveProceedings validates and upserts ForumProceedings.
func (s *Store) SaveProceedings(ctx context.Context, proceedings domain.ForumProceedings) error {
	if err := proceedings.Validate(); err != nil {
		return fmt.Errorf("invalid proceedings: %w", err)
	}
	return inTx(ctx, s.db, func(tx *sql.Tx) error {
		return saveProceedingsTx(ctx, tx, proceedings)
	})
}

func saveProceedingsTx(ctx context.Context, tx *sql.Tx, p domain.ForumProceedings) error {
	frameJSON, err := marshalJSON(p.Frame, "{}")
	if err != nil {
		return err
	}
	evJSON, err := marshalJSON(p.KeyEvidence, "[]")
	if err != nil {
		return err
	}
	issJSON, err := marshalJSON(p.Issues, "[]")
	if err != nil {
		return err
	}
	agrJSON, err := marshalJSON(p.Agreements, "[]")
	if err != nil {
		return err
	}
	otJSON, err := marshalJSON(p.OpenTradeoffs, "[]")
	if err != nil {
		return err
	}
	qaJSON, err := marshalJSON(p.TopQA, "[]")
	if err != nil {
		return err
	}
	spJSON, err := marshalJSON(p.SpinOffSeedTopic, "[]")
	if err != nil {
		return err
	}
	decisionJSON, err := marshalJSON(p.Decision, "")
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `
INSERT INTO proceedings (
	id, session_id, schema_version, topic, frame_json, key_evidence_json,
	issues_json, agreements_json, open_tradeoffs_json, top_qa_json, spinoff_seed_topics_json, decision_json, created_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(session_id) DO UPDATE SET
	id = excluded.id,
	schema_version = excluded.schema_version,
	topic = excluded.topic,
	frame_json = excluded.frame_json,
	key_evidence_json = excluded.key_evidence_json,
	issues_json = excluded.issues_json,
	agreements_json = excluded.agreements_json,
	open_tradeoffs_json = excluded.open_tradeoffs_json,
	top_qa_json = excluded.top_qa_json,
	spinoff_seed_topics_json = excluded.spinoff_seed_topics_json,
	decision_json = excluded.decision_json,
	created_at = excluded.created_at
`,
		p.ID, p.SessionID, p.SchemaVersion, p.Topic, frameJSON, evJSON,
		issJSON, agrJSON, otJSON, qaJSON, spJSON, decisionJSON, formatTime(p.CreatedAt),
	)
	if err != nil {
		return fmt.Errorf("upsert proceedings: %w", err)
	}
	return nil
}

func (s *Store) loadProceedings(ctx context.Context, sessionID string) (*domain.ForumProceedings, error) {
	return queryOptional(ctx, s.db, "proceedings", `
SELECT id, session_id, schema_version, topic, frame_json, key_evidence_json,
       issues_json, agreements_json, open_tradeoffs_json, top_qa_json, spinoff_seed_topics_json, decision_json, created_at
FROM proceedings WHERE session_id = ?
`, []any{sessionID}, func(row *sql.Row) (domain.ForumProceedings, error) {
		var (
			p         domain.ForumProceedings
			frameJSON string
			evJSON    string
			issJSON   string
			agrJSON   string
			otJSON    string
			qaJSON    string
			spJSON    string
			decision  string
			createdAt string
		)
		if err := row.Scan(
			&p.ID, &p.SessionID, &p.SchemaVersion, &p.Topic,
			&frameJSON, &evJSON, &issJSON, &agrJSON, &otJSON, &qaJSON, &spJSON, &decision, &createdAt,
		); err != nil {
			return domain.ForumProceedings{}, err
		}
		fields := []struct {
			raw string
			dst any
		}{
			{frameJSON, &p.Frame},
			{evJSON, &p.KeyEvidence},
			{issJSON, &p.Issues},
			{agrJSON, &p.Agreements},
			{otJSON, &p.OpenTradeoffs},
			{qaJSON, &p.TopQA},
			{spJSON, &p.SpinOffSeedTopic},
			{decision, &p.Decision},
		}
		for _, f := range fields {
			if err := unmarshalJSON(f.raw, f.dst); err != nil {
				return domain.ForumProceedings{}, err
			}
		}
		var err error
		if p.CreatedAt, err = parseTime(createdAt); err != nil {
			return domain.ForumProceedings{}, err
		}
		return p, nil
	})
}
