package sqlite

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"

	"ai-forum/internal/domain"
)

const sessionSelectCols = `
	id, owner_id, engine, schema_version, topic, blueprint_json, current_phase_index,
	current_stage, control_mode, venue_theme, status, created_at, updated_at`

func scanSession(scan func(...any) error) (domain.ForumSession, error) {
	var (
		sess       domain.ForumSession
		bpJSON     string
		stage      string
		ctrlMode   string
		venueTheme string
		status     string
		createdAt  string
		updatedAt  string
	)
	err := scan(
		&sess.ID, &sess.OwnerID, &sess.Engine, &sess.SchemaVersion, &sess.Topic, &bpJSON, &sess.CurrentPhaseIndex,
		&stage, &ctrlMode, &venueTheme, &status, &createdAt, &updatedAt,
	)
	if err != nil {
		return domain.ForumSession{}, err
	}
	if err := json.Unmarshal([]byte(bpJSON), &sess.Blueprint); err != nil {
		return domain.ForumSession{}, fmt.Errorf("unmarshal blueprint: %w", err)
	}
	sess.CurrentStage = domain.Stage(stage)
	sess.ControlMode = domain.ControlMode(ctrlMode)
	if venueTheme == "" {
		sess.VenueTheme = domain.DefaultVenueTheme()
	} else {
		sess.VenueTheme = domain.VenueTheme(venueTheme)
	}
	sess.Status = domain.SessionStatus(status)
	if sess.CreatedAt, err = parseTime(createdAt); err != nil {
		return domain.ForumSession{}, fmt.Errorf("parse session created_at: %w", err)
	}
	if sess.UpdatedAt, err = parseTime(updatedAt); err != nil {
		return domain.ForumSession{}, fmt.Errorf("parse session updated_at: %w", err)
	}
	return sess, nil
}

// SaveSession upserts a validated ForumSession and replaces its participants atomically.
// If embedded Frame or Proceedings are non-nil, they are persisted in the same transaction.
func (s *Store) SaveSession(ctx context.Context, session domain.ForumSession) error {
	if err := session.Validate(); err != nil {
		return fmt.Errorf("invalid session: %w", err)
	}
	bpJSON, err := marshalJSON(session.Blueprint, "{}")
	if err != nil {
		return fmt.Errorf("marshal blueprint: %w", err)
	}
	venue := session.VenueTheme
	if venue == "" {
		venue = domain.DefaultVenueTheme()
	}
	engine := cmp.Or(session.Engine, domain.EngineDemo)

	return inTx(ctx, s.db, func(tx *sql.Tx) error {
		_, err := tx.ExecContext(ctx, `
INSERT INTO sessions (
	id, owner_id, engine, schema_version, topic, blueprint_json, current_phase_index,
	current_stage, control_mode, venue_theme, status, created_at, updated_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
	schema_version = excluded.schema_version,
	topic = excluded.topic,
	blueprint_json = excluded.blueprint_json,
	current_phase_index = excluded.current_phase_index,
	current_stage = excluded.current_stage,
	control_mode = excluded.control_mode,
	venue_theme = excluded.venue_theme,
	status = excluded.status,
	updated_at = excluded.updated_at
`,
			session.ID, session.OwnerID, string(engine), session.SchemaVersion, session.Topic, bpJSON, session.CurrentPhaseIndex,
			string(session.CurrentStage), string(session.ControlMode), string(venue),
			string(session.Status), formatTime(session.CreatedAt), formatTime(session.UpdatedAt),
		)
		if err != nil {
			return fmt.Errorf("upsert session: %w", err)
		}

		if _, err := tx.ExecContext(ctx, `DELETE FROM participants WHERE session_id = ?`, session.ID); err != nil {
			return fmt.Errorf("clear participants: %w", err)
		}
		for i, p := range session.Participants {
			_, err := tx.ExecContext(ctx, `
INSERT INTO participants (
	session_id, id, name, role, subtopic,
	perspective_domain, perspective_lens, perspective_stance, provocation_level, position
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`,
				session.ID, p.ID, p.Name, string(p.Role), p.Subtopic,
				p.Perspective.Domain, p.Perspective.Lens, p.Perspective.Stance, p.Perspective.ProvocationLevel, i,
			)
			if err != nil {
				return fmt.Errorf("insert participant %s: %w", p.ID, err)
			}
		}

		if session.Frame != nil {
			if err := saveDiscussionFrameTx(ctx, tx, *session.Frame); err != nil {
				return err
			}
		}
		if session.Proceedings != nil {
			if err := saveProceedingsTx(ctx, tx, *session.Proceedings); err != nil {
				return err
			}
		}
		return nil
	})
}

// GetSession returns the ForumSession identified by sessionID, or domain.ErrNotFound.
func (s *Store) GetSession(ctx context.Context, sessionID string) (domain.ForumSession, error) {
	row := s.db.QueryRowContext(ctx, `SELECT`+sessionSelectCols+` FROM sessions WHERE id = ?`, sessionID)
	sess, err := scanSession(row.Scan)
	if errors.Is(err, sql.ErrNoRows) {
		return domain.ForumSession{}, domain.ErrNotFound
	}
	if err != nil {
		return domain.ForumSession{}, fmt.Errorf("query session: %w", err)
	}
	participants, err := s.loadParticipants(ctx, sessionID)
	if err != nil {
		return domain.ForumSession{}, err
	}
	sess.Participants = participants
	return sess, nil
}

func (s *Store) loadParticipants(ctx context.Context, sessionID string) ([]domain.Participant, error) {
	return queryAll(ctx, s.db, "participants", `
SELECT id, name, role, subtopic, perspective_domain, perspective_lens, perspective_stance, provocation_level
FROM participants
WHERE session_id = ?
ORDER BY position ASC, id ASC
`, []any{sessionID}, func(rows *sql.Rows) (domain.Participant, error) {
		var p domain.Participant
		var role string
		if err := rows.Scan(
			&p.ID, &p.Name, &role, &p.Subtopic,
			&p.Perspective.Domain, &p.Perspective.Lens, &p.Perspective.Stance, &p.Perspective.ProvocationLevel,
		); err != nil {
			return domain.Participant{}, fmt.Errorf("scan participant: %w", err)
		}
		p.Role = domain.ParticipantRole(role)
		return p, nil
	})
}

// ListSessions returns the owner's sessions ordered by created_at DESC, id ASC.
func (s *Store) ListSessions(ctx context.Context, ownerID string) ([]domain.ForumSession, error) {
	sessions, err := queryAll(ctx, s.db, "sessions",
		`SELECT`+sessionSelectCols+` FROM sessions WHERE owner_id = ? ORDER BY created_at DESC, id ASC`,
		[]any{ownerID},
		func(rows *sql.Rows) (domain.ForumSession, error) { return scanSession(rows.Scan) },
	)
	if err != nil {
		return nil, err
	}
	if len(sessions) == 0 {
		return []domain.ForumSession{}, nil
	}

	type keyedParticipant struct {
		sessionID string
		p         domain.Participant
	}
	rows, err := queryAll(ctx, s.db, "all participants", `
SELECT session_id, id, name, role, subtopic, perspective_domain, perspective_lens, perspective_stance, provocation_level
FROM participants
WHERE session_id IN (SELECT id FROM sessions WHERE owner_id = ?)
ORDER BY session_id ASC, position ASC, id ASC
`, []any{ownerID}, func(r *sql.Rows) (keyedParticipant, error) {
		var kp keyedParticipant
		var role string
		if err := r.Scan(
			&kp.sessionID, &kp.p.ID, &kp.p.Name, &role, &kp.p.Subtopic,
			&kp.p.Perspective.Domain, &kp.p.Perspective.Lens, &kp.p.Perspective.Stance, &kp.p.Perspective.ProvocationLevel,
		); err != nil {
			return keyedParticipant{}, fmt.Errorf("scan participant: %w", err)
		}
		kp.p.Role = domain.ParticipantRole(role)
		return kp, nil
	})
	if err != nil {
		return nil, err
	}

	bySession := make(map[string][]domain.Participant, len(sessions))
	for _, kp := range rows {
		bySession[kp.sessionID] = append(bySession[kp.sessionID], kp.p)
	}
	for i := range sessions {
		sessions[i].Participants = bySession[sessions[i].ID]
	}
	return sessions, nil
}

// CountCall adds one model call to the forum in a single statement, so parallel speakers cannot
// slip past the limit.
func (s *Store) CountCall(ctx context.Context, sessionID string, limit int) (bool, error) {
	res, err := s.db.ExecContext(ctx,
		`UPDATE sessions SET model_calls = model_calls + 1 WHERE id = ? AND model_calls < ?`, sessionID, limit)
	if err != nil {
		return false, fmt.Errorf("count model call: %w", err)
	}
	n, err := res.RowsAffected()
	return n == 1, err
}
