package sqlite

import (
	"context"
	"database/sql"
	"fmt"

	"ai-forum/internal/domain"
)

// AppendStageEvent validates and appends a StageEvent to the session timeline.
func (s *Store) AppendStageEvent(ctx context.Context, event domain.StageEvent) error {
	if err := event.Validate(); err != nil {
		return fmt.Errorf("invalid stage event: %w", err)
	}
	choreoJSON := ""
	if event.Choreography != nil {
		var err error
		choreoJSON, err = marshalJSON(event.Choreography, "")
		if err != nil {
			return err
		}
	}
	_, err := s.db.ExecContext(ctx, `
INSERT INTO stage_events (
	id, session_id, schema_version, seq, phase_id, stage, speaker_id, speech_act,
	target_id, issue_id, summary, body, inner_thought, choreography_json, token_count, timestamp
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`,
		event.ID, event.SessionID, event.SchemaVersion, event.Seq, event.PhaseID,
		string(event.Stage), event.SpeakerID, string(event.SpeechAct), event.TargetID,
		event.IssueID, event.Summary, event.Body, event.InnerThought, choreoJSON,
		event.TokenCount, formatTime(event.Timestamp),
	)
	if err != nil {
		return fmt.Errorf("insert stage event: %w", err)
	}
	return nil
}

// ListStageEvents returns timeline events for sessionID with seq > afterSeq ordered by seq ASC.
func (s *Store) ListStageEvents(ctx context.Context, sessionID string, afterSeq int64) ([]domain.StageEvent, error) {
	return queryAll(ctx, s.db, "stage events", `
SELECT id, session_id, schema_version, seq, phase_id, stage, speaker_id, speech_act,
       target_id, issue_id, summary, body, inner_thought, choreography_json, token_count, timestamp
FROM stage_events
WHERE session_id = ? AND seq > ?
ORDER BY seq ASC
`, []any{sessionID, afterSeq}, func(rows *sql.Rows) (domain.StageEvent, error) {
		var (
			ev         domain.StageEvent
			stage      string
			act        string
			choreoJSON string
			ts         string
		)
		if err := rows.Scan(
			&ev.ID, &ev.SessionID, &ev.SchemaVersion, &ev.Seq, &ev.PhaseID,
			&stage, &ev.SpeakerID, &act, &ev.TargetID, &ev.IssueID,
			&ev.Summary, &ev.Body, &ev.InnerThought, &choreoJSON, &ev.TokenCount, &ts,
		); err != nil {
			return domain.StageEvent{}, err
		}
		ev.Stage = domain.Stage(stage)
		ev.SpeechAct = domain.SpeechAct(act)
		if choreoJSON != "" {
			var c domain.StageChoreography
			if err := unmarshalJSON(choreoJSON, &c); err != nil {
				return domain.StageEvent{}, err
			}
			ev.Choreography = &c
		}
		var err error
		if ev.Timestamp, err = parseTime(ts); err != nil {
			return domain.StageEvent{}, err
		}
		return ev, nil
	})
}
