package sqlite

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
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
		if _, err := db.Exec(p); err != nil {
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

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	venue := session.VenueTheme
	if venue == "" {
		venue = domain.DefaultVenueTheme()
	}

	_, err = tx.ExecContext(ctx, `
INSERT INTO sessions (
	id, schema_version, topic, blueprint_json, current_phase_index,
	current_stage, control_mode, venue_theme, status, created_at, updated_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
		session.ID,
		session.SchemaVersion,
		session.Topic,
		bpJSON,
		session.CurrentPhaseIndex,
		string(session.CurrentStage),
		string(session.ControlMode),
		string(venue),
		string(session.Status),
		formatTime(session.CreatedAt),
		formatTime(session.UpdatedAt),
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
			session.ID,
			p.ID,
			p.Name,
			string(p.Role),
			p.Subtopic,
			p.Perspective.Domain,
			p.Perspective.Lens,
			p.Perspective.Stance,
			p.Perspective.ProvocationLevel,
			i,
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

	return tx.Commit()
}

// GetSession returns the ForumSession identified by sessionID, or domain.ErrNotFound.
func (s *Store) GetSession(ctx context.Context, sessionID string) (domain.ForumSession, error) {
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
	err := s.db.QueryRowContext(ctx, `
SELECT id, schema_version, topic, blueprint_json, current_phase_index,
       current_stage, control_mode, venue_theme, status, created_at, updated_at
FROM sessions WHERE id = ?
`, sessionID).Scan(
		&sess.ID,
		&sess.SchemaVersion,
		&sess.Topic,
		&bpJSON,
		&sess.CurrentPhaseIndex,
		&stage,
		&ctrlMode,
		&venueTheme,
		&status,
		&createdAt,
		&updatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return domain.ForumSession{}, domain.ErrNotFound
	}
	if err != nil {
		return domain.ForumSession{}, fmt.Errorf("query session: %w", err)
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

	participants, err := s.loadParticipants(ctx, sessionID)
	if err != nil {
		return domain.ForumSession{}, err
	}
	sess.Participants = participants
	return sess, nil
}

func (s *Store) loadParticipants(ctx context.Context, sessionID string) ([]domain.Participant, error) {
	rows, err := s.db.QueryContext(ctx, `
SELECT id, name, role, subtopic, perspective_domain, perspective_lens, perspective_stance, provocation_level
FROM participants
WHERE session_id = ?
ORDER BY position ASC, id ASC
`, sessionID)
	if err != nil {
		return nil, fmt.Errorf("query participants: %w", err)
	}
	defer rows.Close()

	var out []domain.Participant
	for rows.Next() {
		var p domain.Participant
		var role string
		if err := rows.Scan(
			&p.ID,
			&p.Name,
			&role,
			&p.Subtopic,
			&p.Perspective.Domain,
			&p.Perspective.Lens,
			&p.Perspective.Stance,
			&p.Perspective.ProvocationLevel,
		); err != nil {
			return nil, fmt.Errorf("scan participant: %w", err)
		}
		p.Role = domain.ParticipantRole(role)
		out = append(out, p)
	}
	return out, rows.Err()
}

// ListSessions returns all sessions ordered by created_at DESC, id ASC.
func (s *Store) ListSessions(ctx context.Context) ([]domain.ForumSession, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id FROM sessions ORDER BY created_at DESC, id ASC`)
	if err != nil {
		return nil, fmt.Errorf("list sessions: %w", err)
	}
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			_ = rows.Close()
			return nil, err
		}
		ids = append(ids, id)
	}
	if err := rows.Close(); err != nil {
		return nil, err
	}

	out := make([]domain.ForumSession, 0, len(ids))
	for _, id := range ids {
		sess, err := s.GetSession(ctx, id)
		if err != nil {
			return nil, err
		}
		out = append(out, sess)
	}
	return out, nil
}

// SaveDiscussionFrame validates and upserts a DiscussionFrame.
func (s *Store) SaveDiscussionFrame(ctx context.Context, frame domain.DiscussionFrame) error {
	if err := frame.ValidateEnvelope(); err != nil {
		return fmt.Errorf("invalid discussion frame: %w", err)
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if err := saveDiscussionFrameTx(ctx, tx, frame); err != nil {
		return err
	}
	return tx.Commit()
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
		frame.ID,
		frame.SessionID,
		frame.SchemaVersion,
		string(frame.FramedBy),
		cq,
		sr,
		st,
		ta,
		formatTime(frame.CreatedAt),
	)
	if err != nil {
		return fmt.Errorf("upsert discussion frame: %w", err)
	}
	return nil
}

func (s *Store) loadDiscussionFrame(ctx context.Context, sessionID string) (*domain.DiscussionFrame, error) {
	var (
		f         domain.DiscussionFrame
		framedBy  string
		cq, sr    string
		st, ta    string
		createdAt string
	)
	err := s.db.QueryRowContext(ctx, `
SELECT id, session_id, schema_version, framed_by,
       core_questions_json, scope_and_rules_json, subtopics_json, tension_axes_json, created_at
FROM discussion_frames WHERE session_id = ?
`, sessionID).Scan(&f.ID, &f.SessionID, &f.SchemaVersion, &framedBy, &cq, &sr, &st, &ta, &createdAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("query discussion frame: %w", err)
	}
	f.FramedBy = domain.FrameAuthor(framedBy)
	if err := json.Unmarshal([]byte(cq), &f.CoreQuestions); err != nil {
		return nil, err
	}
	if err := json.Unmarshal([]byte(sr), &f.ScopeAndRules); err != nil {
		return nil, err
	}
	if err := json.Unmarshal([]byte(st), &f.Subtopics); err != nil {
		return nil, err
	}
	if err := json.Unmarshal([]byte(ta), &f.TensionAxes); err != nil {
		return nil, err
	}
	if f.CreatedAt, err = parseTime(createdAt); err != nil {
		return nil, err
	}
	return &f, nil
}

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
	_, err = s.db.ExecContext(ctx, `
INSERT INTO issue_summaries (
	id, session_id, schema_version, speaker_id, subtopic, summary, evidence_json, issues_json, created_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
	session_id = excluded.session_id,
	schema_version = excluded.schema_version,
	speaker_id = excluded.speaker_id,
	subtopic = excluded.subtopic,
	summary = excluded.summary,
	evidence_json = excluded.evidence_json,
	issues_json = excluded.issues_json,
	created_at = excluded.created_at
`,
		summary.ID,
		summary.SessionID,
		summary.SchemaVersion,
		summary.SpeakerID,
		summary.Subtopic,
		summary.Summary,
		evJSON,
		issJSON,
		formatTime(summary.CreatedAt),
	)
	if err != nil {
		return fmt.Errorf("upsert issue summary: %w", err)
	}
	return nil
}

func (s *Store) loadIssueSummaries(ctx context.Context, sessionID string) ([]domain.IssueSummary, error) {
	rows, err := s.db.QueryContext(ctx, `
SELECT id, session_id, schema_version, speaker_id, subtopic, summary, evidence_json, issues_json, created_at
FROM issue_summaries
WHERE session_id = ?
ORDER BY created_at ASC, id ASC
`, sessionID)
	if err != nil {
		return nil, fmt.Errorf("query issue summaries: %w", err)
	}
	defer rows.Close()

	var out []domain.IssueSummary
	for rows.Next() {
		var (
			sum       domain.IssueSummary
			evJSON    string
			issJSON   string
			createdAt string
		)
		if err := rows.Scan(
			&sum.ID,
			&sum.SessionID,
			&sum.SchemaVersion,
			&sum.SpeakerID,
			&sum.Subtopic,
			&sum.Summary,
			&evJSON,
			&issJSON,
			&createdAt,
		); err != nil {
			return nil, err
		}
		if err := json.Unmarshal([]byte(evJSON), &sum.Evidence); err != nil {
			return nil, err
		}
		if err := json.Unmarshal([]byte(issJSON), &sum.Issues); err != nil {
			return nil, err
		}
		if sum.CreatedAt, err = parseTime(createdAt); err != nil {
			return nil, err
		}
		out = append(out, sum)
	}
	return out, rows.Err()
}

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
		event.ID,
		event.SessionID,
		event.SchemaVersion,
		event.Seq,
		event.PhaseID,
		string(event.Stage),
		event.SpeakerID,
		string(event.SpeechAct),
		event.TargetID,
		event.IssueID,
		event.Summary,
		event.Body,
		event.InnerThought,
		choreoJSON,
		event.TokenCount,
		formatTime(event.Timestamp),
	)
	if err != nil {
		return fmt.Errorf("insert stage event: %w", err)
	}
	return nil
}

// ListStageEvents returns timeline events for sessionID with seq > afterSeq ordered by seq ASC.
func (s *Store) ListStageEvents(ctx context.Context, sessionID string, afterSeq int64) ([]domain.StageEvent, error) {
	rows, err := s.db.QueryContext(ctx, `
SELECT id, session_id, schema_version, seq, phase_id, stage, speaker_id, speech_act,
       target_id, issue_id, summary, body, inner_thought, choreography_json, token_count, timestamp
FROM stage_events
WHERE session_id = ? AND seq > ?
ORDER BY seq ASC
`, sessionID, afterSeq)
	if err != nil {
		return nil, fmt.Errorf("query stage events: %w", err)
	}
	defer rows.Close()

	var out []domain.StageEvent
	for rows.Next() {
		var (
			ev         domain.StageEvent
			stage      string
			act        string
			choreoJSON string
			ts         string
		)
		if err := rows.Scan(
			&ev.ID,
			&ev.SessionID,
			&ev.SchemaVersion,
			&ev.Seq,
			&ev.PhaseID,
			&stage,
			&ev.SpeakerID,
			&act,
			&ev.TargetID,
			&ev.IssueID,
			&ev.Summary,
			&ev.Body,
			&ev.InnerThought,
			&choreoJSON,
			&ev.TokenCount,
			&ts,
		); err != nil {
			return nil, err
		}
		ev.Stage = domain.Stage(stage)
		ev.SpeechAct = domain.SpeechAct(act)
		if choreoJSON != "" {
			var c domain.StageChoreography
			if err := json.Unmarshal([]byte(choreoJSON), &c); err != nil {
				return nil, err
			}
			ev.Choreography = &c
		}
		if ev.Timestamp, err = parseTime(ts); err != nil {
			return nil, err
		}
		out = append(out, ev)
	}
	return out, rows.Err()
}

// SaveQaItem validates and upserts a QaBoardItem along with its contributions.
func (s *Store) SaveQaItem(ctx context.Context, item domain.QaBoardItem) error {
	if err := item.Validate(); err != nil {
		return fmt.Errorf("invalid qa item: %w", err)
	}
	mergedJSON, err := marshalJSON(item.MergedFrom, "[]")
	if err != nil {
		return err
	}
	ansJSON := ""
	if item.Answer != nil {
		ansJSON, err = marshalJSON(item.Answer, "")
		if err != nil {
			return err
		}
	}
	status := item.Status
	if status == "" {
		status = domain.QaStatusOpen
	}
	schemaVersion := item.SchemaVersion
	if schemaVersion == "" {
		schemaVersion = domain.SchemaVersion
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	_, err = tx.ExecContext(ctx, `
INSERT INTO qa_items (
	id, session_id, schema_version, issue_id, kind, prompt,
	upvotes, priority_score, merged_from_json, status, answer_json, created_at, updated_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
	session_id = excluded.session_id,
	schema_version = excluded.schema_version,
	issue_id = excluded.issue_id,
	kind = excluded.kind,
	prompt = excluded.prompt,
	upvotes = excluded.upvotes,
	priority_score = excluded.priority_score,
	merged_from_json = excluded.merged_from_json,
	status = excluded.status,
	answer_json = excluded.answer_json,
	updated_at = excluded.updated_at
`,
		item.ID,
		item.SessionID,
		schemaVersion,
		item.IssueID,
		string(item.Kind),
		item.Prompt,
		item.Upvotes,
		item.PriorityScore,
		mergedJSON,
		string(status),
		ansJSON,
		item.CreatedAt,
		item.UpdatedAt,
	)
	if err != nil {
		return fmt.Errorf("upsert qa item: %w", err)
	}

	for _, c := range item.Contributions {
		_, err := tx.ExecContext(ctx, `
INSERT INTO qa_comments (id, session_id, qa_item_id, author_id, kind, body, created_at)
VALUES (?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
	author_id = excluded.author_id,
	kind = excluded.kind,
	body = excluded.body,
	created_at = excluded.created_at
`,
			c.ID,
			item.SessionID,
			item.ID,
			c.AuthorID,
			string(c.Kind),
			c.Body,
			c.CreatedAt,
		)
		if err != nil {
			return fmt.Errorf("upsert qa comment %s: %w", c.ID, err)
		}
	}

	return tx.Commit()
}

// AddQaContribution validates and inserts an audience contribution onto an existing QA item.
func (s *Store) AddQaContribution(ctx context.Context, sessionID, qaItemID string, contrib domain.AudienceContribution) error {
	if strings.TrimSpace(contrib.ID) == "" || strings.TrimSpace(contrib.Body) == "" {
		return errors.New("audience contribution requires id and body")
	}
	switch contrib.Kind {
	case domain.ContributionExperience,
		domain.ContributionAlternative,
		domain.ContributionSocialConvention,
		domain.ContributionBelief,
		domain.ContributionHeuristic:
	default:
		return errors.New("unsupported audience contribution kind: " + string(contrib.Kind))
	}

	var existingSession string
	err := s.db.QueryRowContext(ctx, `SELECT session_id FROM qa_items WHERE id = ?`, qaItemID).Scan(&existingSession)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && existingSession != sessionID) {
		return domain.ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("verify qa item: %w", err)
	}

	_, err = s.db.ExecContext(ctx, `
INSERT INTO qa_comments (id, session_id, qa_item_id, author_id, kind, body, created_at)
VALUES (?, ?, ?, ?, ?, ?, ?)
`,
		contrib.ID,
		sessionID,
		qaItemID,
		contrib.AuthorID,
		string(contrib.Kind),
		contrib.Body,
		contrib.CreatedAt,
	)
	if err != nil {
		return fmt.Errorf("insert qa comment: %w", err)
	}
	return nil
}

// RecordQaUpvote atomically validates and applies an upvote delta to a QA item.
func (s *Store) RecordQaUpvote(ctx context.Context, rec domain.QaUpvoteRecord) (int, error) {
	if strings.TrimSpace(rec.ID) == "" || strings.TrimSpace(rec.SessionID) == "" || strings.TrimSpace(rec.QaItemID) == "" {
		return 0, errors.New("upvote record requires id, session_id, and qa_item_id")
	}
	if rec.CreatedAt.IsZero() {
		return 0, errors.New("upvote record requires non-zero created_at")
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback() }()

	var (
		existingSession string
		currentUpvotes  int
	)
	err = tx.QueryRowContext(ctx, `SELECT session_id, upvotes FROM qa_items WHERE id = ?`, rec.QaItemID).Scan(&existingSession, &currentUpvotes)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && existingSession != rec.SessionID) {
		return 0, domain.ErrNotFound
	}
	if err != nil {
		return 0, fmt.Errorf("query qa item upvotes: %w", err)
	}

	next := currentUpvotes + rec.Delta
	if next < 0 {
		return 0, errors.New("upvote count cannot be negative")
	}

	if _, err := tx.ExecContext(ctx, `UPDATE qa_items SET upvotes = ?, updated_at = ? WHERE id = ?`, next, formatTime(rec.CreatedAt), rec.QaItemID); err != nil {
		return 0, fmt.Errorf("update qa item upvotes: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `
INSERT INTO qa_upvotes (id, session_id, qa_item_id, voter_id, delta, created_at)
VALUES (?, ?, ?, ?, ?, ?)
`, rec.ID, rec.SessionID, rec.QaItemID, rec.VoterID, rec.Delta, formatTime(rec.CreatedAt)); err != nil {
		return 0, fmt.Errorf("insert qa upvote: %w", err)
	}

	if err := tx.Commit(); err != nil {
		return 0, err
	}
	return next, nil
}

// SaveProceedings validates and upserts ForumProceedings.
func (s *Store) SaveProceedings(ctx context.Context, proceedings domain.ForumProceedings) error {
	if err := proceedings.Validate(); err != nil {
		return fmt.Errorf("invalid proceedings: %w", err)
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if err := saveProceedingsTx(ctx, tx, proceedings); err != nil {
		return err
	}
	return tx.Commit()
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
	_, err = tx.ExecContext(ctx, `
INSERT INTO proceedings (
	id, session_id, schema_version, topic, frame_json, key_evidence_json,
	issues_json, agreements_json, open_tradeoffs_json, top_qa_json, spinoff_seed_topics_json, created_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
	created_at = excluded.created_at
`,
		p.ID,
		p.SessionID,
		p.SchemaVersion,
		p.Topic,
		frameJSON,
		evJSON,
		issJSON,
		agrJSON,
		otJSON,
		qaJSON,
		spJSON,
		formatTime(p.CreatedAt),
	)
	if err != nil {
		return fmt.Errorf("upsert proceedings: %w", err)
	}
	return nil
}

func (s *Store) loadProceedings(ctx context.Context, sessionID string) (*domain.ForumProceedings, error) {
	var (
		p         domain.ForumProceedings
		frameJSON string
		evJSON    string
		issJSON   string
		agrJSON   string
		otJSON    string
		qaJSON    string
		spJSON    string
		createdAt string
	)
	err := s.db.QueryRowContext(ctx, `
SELECT id, session_id, schema_version, topic, frame_json, key_evidence_json,
       issues_json, agreements_json, open_tradeoffs_json, top_qa_json, spinoff_seed_topics_json, created_at
FROM proceedings WHERE session_id = ?
`, sessionID).Scan(
		&p.ID, &p.SessionID, &p.SchemaVersion, &p.Topic,
		&frameJSON, &evJSON, &issJSON, &agrJSON, &otJSON, &qaJSON, &spJSON, &createdAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("query proceedings: %w", err)
	}
	if err := json.Unmarshal([]byte(frameJSON), &p.Frame); err != nil {
		return nil, err
	}
	if err := json.Unmarshal([]byte(evJSON), &p.KeyEvidence); err != nil {
		return nil, err
	}
	if err := json.Unmarshal([]byte(issJSON), &p.Issues); err != nil {
		return nil, err
	}
	if err := json.Unmarshal([]byte(agrJSON), &p.Agreements); err != nil {
		return nil, err
	}
	if err := json.Unmarshal([]byte(otJSON), &p.OpenTradeoffs); err != nil {
		return nil, err
	}
	if err := json.Unmarshal([]byte(qaJSON), &p.TopQA); err != nil {
		return nil, err
	}
	if err := json.Unmarshal([]byte(spJSON), &p.SpinOffSeedTopic); err != nil {
		return nil, err
	}
	if p.CreatedAt, err = parseTime(createdAt); err != nil {
		return nil, err
	}
	return &p, nil
}

func (s *Store) loadQaItems(ctx context.Context, sessionID string) ([]domain.QaBoardItem, error) {
	rows, err := s.db.QueryContext(ctx, `
SELECT id, session_id, schema_version, issue_id, kind, prompt,
       upvotes, priority_score, merged_from_json, status, answer_json, created_at, updated_at
FROM qa_items
WHERE session_id = ?
`, sessionID)
	if err != nil {
		return nil, fmt.Errorf("query qa items: %w", err)
	}
	defer rows.Close()

	var items []domain.QaBoardItem
	for rows.Next() {
		var (
			item       domain.QaBoardItem
			kind       string
			mergedJSON string
			status     string
			ansJSON    string
		)
		if err := rows.Scan(
			&item.ID,
			&item.SessionID,
			&item.SchemaVersion,
			&item.IssueID,
			&kind,
			&item.Prompt,
			&item.Upvotes,
			&item.PriorityScore,
			&mergedJSON,
			&status,
			&ansJSON,
			&item.CreatedAt,
			&item.UpdatedAt,
		); err != nil {
			return nil, err
		}
		item.Kind = domain.QuestionKind(kind)
		item.Status = domain.QaItemStatus(status)
		if mergedJSON != "" {
			if err := json.Unmarshal([]byte(mergedJSON), &item.MergedFrom); err != nil {
				return nil, err
			}
		}
		if ansJSON != "" {
			var ans domain.HigherOrderAnswer
			if err := json.Unmarshal([]byte(ansJSON), &ans); err != nil {
				return nil, err
			}
			item.Answer = &ans
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	for i := range items {
		cRows, err := s.db.QueryContext(ctx, `
SELECT id, author_id, kind, body, created_at
FROM qa_comments
WHERE qa_item_id = ?
ORDER BY created_at ASC, id ASC
`, items[i].ID)
		if err != nil {
			return nil, fmt.Errorf("query qa comments for %s: %w", items[i].ID, err)
		}
		var contribs []domain.AudienceContribution
		for cRows.Next() {
			var c domain.AudienceContribution
			var kind string
			if err := cRows.Scan(&c.ID, &c.AuthorID, &kind, &c.Body, &c.CreatedAt); err != nil {
				_ = cRows.Close()
				return nil, err
			}
			c.Kind = domain.ContributionKind(kind)
			contribs = append(contribs, c)
		}
		if err := cRows.Close(); err != nil {
			return nil, err
		}
		items[i].Contributions = contribs
	}

	return domain.PrioritizeQaBoard(items), nil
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
