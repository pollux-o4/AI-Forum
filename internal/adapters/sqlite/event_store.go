package sqlite

import (
	"context"
	"fmt"
	"slices"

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
	evJSON := ""
	if len(event.Evidence) > 0 {
		var err error
		evJSON, err = marshalJSON(event.Evidence, "")
		if err != nil {
			return err
		}
	}
	raisedJSON := ""
	if len(event.Raised) > 0 {
		var err error
		raisedJSON, err = marshalJSON(event.Raised, "")
		if err != nil {
			return err
		}
	}
	_, err := s.db.ExecContext(ctx, `
INSERT INTO stage_events (
	id, session_id, schema_version, seq, phase_id, stage, speaker_id, speech_act,
	target_id, issue_id, summary, body, inner_thought, choreography_json,
	evidence_json, raised_json, token_count, timestamp
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`,
		event.ID, event.SessionID, event.SchemaVersion, event.Seq, event.PhaseID,
		string(event.Stage), event.SpeakerID, string(event.SpeechAct), event.TargetID,
		event.IssueID, event.Summary, event.Body, event.InnerThought, choreoJSON,
		evJSON, raisedJSON, event.TokenCount, formatTime(event.Timestamp),
	)
	if err != nil {
		return fmt.Errorf("insert stage event: %w", err)
	}
	return nil
}

// ListStageEvents returns timeline events for sessionID with seq > afterSeq ordered by seq ASC.
// Speeches are only ever added, so each one is read from disk once and only new ones are queried.
func (s *Store) ListStageEvents(ctx context.Context, sessionID string, afterSeq int64) ([]domain.StageEvent, error) {
	known := s.timeline.of(sessionID)
	fresh, err := s.queryStageEvents(ctx, sessionID, int64(len(known)))
	if err != nil {
		return nil, err
	}
	s.timeline.extend(sessionID, fresh)
	skip := min(max(0, afterSeq), int64(len(known)))
	events := slices.Concat(known[skip:], fresh)
	return slices.DeleteFunc(events, func(ev domain.StageEvent) bool { return ev.Seq <= afterSeq }), nil
}

func (s *Store) queryStageEvents(ctx context.Context, sessionID string, afterSeq int64) ([]domain.StageEvent, error) {
	rows, err := s.stmts.listStageEvents.QueryContext(ctx, sessionID, afterSeq)
	if err != nil {
		return nil, fmt.Errorf("query stage events: %w", err)
	}
	defer rows.Close()

	// 스캔 버퍼를 루프 밖에 두어 행마다 힙 할당이 생기지 않게 한다.
	var (
		out        []domain.StageEvent
		ev         domain.StageEvent
		stage      string
		act        string
		choreoJSON string
		evJSON     string
		raisedJSON string
		ts         string
	)
	for rows.Next() {
		ev.Choreography = nil
		ev.Evidence = nil
		ev.Raised = nil
		if err := rows.Scan(
			&ev.ID, &ev.SchemaVersion, &ev.Seq, &ev.PhaseID,
			&stage, &ev.SpeakerID, &act, &ev.TargetID, &ev.IssueID,
			&ev.Summary, &ev.Body, &ev.InnerThought, &choreoJSON,
			&evJSON, &raisedJSON, &ev.TokenCount, &ts,
		); err != nil {
			return nil, err
		}
		ev.SessionID = sessionID
		ev.Stage = domain.Stage(stage)
		ev.SpeechAct = domain.SpeechAct(act)
		if choreoJSON != "" {
			var c domain.StageChoreography
			if err := unmarshalJSON(choreoJSON, &c); err != nil {
				return nil, err
			}
			ev.Choreography = &c
		}
		if evJSON != "" {
			if err := unmarshalJSON(evJSON, &ev.Evidence); err != nil {
				return nil, err
			}
		}
		if raisedJSON != "" {
			if err := unmarshalJSON(raisedJSON, &ev.Raised); err != nil {
				return nil, err
			}
		}
		if ev.Timestamp, err = parseTime(ts); err != nil {
			return nil, err
		}
		out = append(out, ev)
	}
	return out, rows.Err()
}
