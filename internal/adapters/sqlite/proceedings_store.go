package sqlite

import (
	"context"
	"database/sql"
	"errors"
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
	pointsJSON := ""
	if len(p.Points) > 0 {
		pointsJSON, err = marshalJSON(p.Points, "")
		if err != nil {
			return err
		}
	}
	qaJSON, err := marshalJSON(p.TopQA, "[]")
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
	points_json, top_qa_json, decision_json, created_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(session_id) DO UPDATE SET
	id = excluded.id,
	schema_version = excluded.schema_version,
	topic = excluded.topic,
	frame_json = excluded.frame_json,
	key_evidence_json = excluded.key_evidence_json,
	points_json = excluded.points_json,
	top_qa_json = excluded.top_qa_json,
	decision_json = excluded.decision_json,
	created_at = excluded.created_at
`,
		p.ID, p.SessionID, p.SchemaVersion, p.Topic, frameJSON, evJSON,
		pointsJSON, qaJSON, decisionJSON, formatTime(p.CreatedAt),
	)
	if err != nil {
		return fmt.Errorf("upsert proceedings: %w", err)
	}
	return nil
}

func (s *Store) loadProceedings(ctx context.Context, sessionID string) (*domain.ForumProceedings, error) {
	var (
		p          domain.ForumProceedings
		frameJSON  string
		evJSON     string
		pointsJSON string
		qaJSON     string
		decision   string
		createdAt  string
	)
	err := s.stmts.loadProceedings.QueryRowContext(ctx, sessionID).Scan(
		&p.ID, &p.SessionID, &p.SchemaVersion, &p.Topic,
		&frameJSON, &evJSON, &pointsJSON, &qaJSON, &decision, &createdAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("query proceedings: %w", err)
	}
	fields := []struct {
		raw string
		dst any
	}{
		{frameJSON, &p.Frame},
		{evJSON, &p.KeyEvidence},
		{pointsJSON, &p.Points},
		{qaJSON, &p.TopQA},
		{decision, &p.Decision},
	}
	for _, f := range fields {
		if err := unmarshalJSON(f.raw, f.dst); err != nil {
			return nil, err
		}
	}
	if p.CreatedAt, err = parseTime(createdAt); err != nil {
		return nil, err
	}
	return &p, nil
}
