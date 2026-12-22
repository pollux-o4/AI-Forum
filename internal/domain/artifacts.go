package domain

import (
	"errors"
	"strings"
	"time"
)

// FrameAuthor identifies who established the opening discussion frame (FORUM-001).
type FrameAuthor string

const (
	FrameByUser           FrameAuthor = "user"
	FrameByModeratorAI    FrameAuthor = "moderator_ai"
	FrameByKeynoteSpeaker FrameAuthor = "keynote_speaker"
)

// DiscussionFrame is the mandatory output of the opening keynote (FORUM-001).
// Either a human user or the moderator AI (or keynote speaker) establishes the big picture.
type DiscussionFrame struct {
	ID            string      `json:"id,omitempty"`
	SessionID     string      `json:"session_id,omitempty"`
	SchemaVersion string      `json:"schema_version,omitempty"`
	FramedBy      FrameAuthor `json:"framed_by"`
	CoreQuestions []string    `json:"core_questions"`
	ScopeAndRules []string    `json:"scope_and_rules"`
	Subtopics     []string    `json:"subtopics"`
	TensionAxes   []string    `json:"tension_axes"`
	CreatedAt     time.Time   `json:"created_at,omitempty"`
}

// Validate checks that the opening frame declares a valid author and at least one core question.
func (f DiscussionFrame) Validate() error {
	switch f.FramedBy {
	case FrameByUser, FrameByModeratorAI, FrameByKeynoteSpeaker:
	default:
		return errors.New("discussion frame must be authored by user, moderator_ai, or keynote_speaker")
	}
	if len(f.CoreQuestions) == 0 {
		return errors.New("discussion frame requires at least one core question")
	}
	return nil
}

// ValidateEnvelope validates the semantic frame plus DATA-001 persistence envelope fields.
func (f DiscussionFrame) ValidateEnvelope() error {
	if err := f.Validate(); err != nil {
		return err
	}
	if strings.TrimSpace(f.ID) == "" || strings.TrimSpace(f.SessionID) == "" {
		return errors.New("discussion frame requires id and session_id")
	}
	if f.SchemaVersion != SchemaVersion {
		return errors.New("discussion frame schema_version must be " + SchemaVersion)
	}
	if f.CreatedAt.IsZero() {
		return errors.New("discussion frame requires non-zero created_at")
	}
	return nil
}

// Evidence captures concrete data or reasoning surfaced during presentations or debate.
type Evidence struct {
	ID        string `json:"id"`
	Summary   string `json:"summary"`
	SourceRef string `json:"source_ref,omitempty"`
}

// Issue represents a core contention point carried forward into panel debate and Q&A.
type Issue struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	Description string `json:"description"`
	RaisedBy    string `json:"raised_by"`
}

// PresentationArtifact models the two distinct segments of an expert presentation (FORUM-001):
// 1) Monologue (uninterrupted expert delivery on a specialized subtopic), and
// 2) Core Evidence & Issues (structured foundation for panel debate).
type PresentationArtifact struct {
	ID            string     `json:"id,omitempty"`
	SessionID     string     `json:"session_id,omitempty"`
	SchemaVersion string     `json:"schema_version,omitempty"`
	SpeakerID     string     `json:"speaker_id"`
	Subtopic      string     `json:"subtopic"`
	Monologue     string     `json:"monologue"`
	Evidence      []Evidence `json:"evidence"`
	Issues        []Issue    `json:"issues"`
	Summary       string     `json:"summary,omitempty"`
	CreatedAt     time.Time  `json:"created_at,omitempty"`
}

// Validate enforces that both the monologue segment and the core data/issue segment exist.
func (p PresentationArtifact) Validate() error {
	if p.SpeakerID == "" || p.Subtopic == "" {
		return errors.New("presentation requires speaker_id and subtopic")
	}
	if p.Monologue == "" {
		return errors.New("presentation requires monologue segment")
	}
	if len(p.Evidence) == 0 || len(p.Issues) == 0 {
		return errors.New("presentation requires both core evidence and raised issues")
	}
	return nil
}

// ValidateEnvelope validates the presentation segments plus DATA-001 persistence envelope fields.
func (p PresentationArtifact) ValidateEnvelope() error {
	if err := p.Validate(); err != nil {
		return err
	}
	if strings.TrimSpace(p.ID) == "" || strings.TrimSpace(p.SessionID) == "" {
		return errors.New("presentation requires id and session_id")
	}
	if p.SchemaVersion != SchemaVersion {
		return errors.New("presentation schema_version must be " + SchemaVersion)
	}
	if p.CreatedAt.IsZero() {
		return errors.New("presentation requires non-zero created_at")
	}
	return nil
}

// ToIssueSummary converts a validated PresentationArtifact into a compact IssueSummary handoff.
func (p PresentationArtifact) ToIssueSummary(id, sessionID string, now time.Time) (IssueSummary, error) {
	if err := p.Validate(); err != nil {
		return IssueSummary{}, err
	}
	summary := strings.TrimSpace(p.Summary)
	if summary == "" {
		summary = strings.TrimSpace(p.Monologue)
	}
	out := IssueSummary{
		ID:            id,
		SessionID:     sessionID,
		SchemaVersion: SchemaVersion,
		SpeakerID:     p.SpeakerID,
		Subtopic:      p.Subtopic,
		Summary:       summary,
		Evidence:      p.Evidence,
		Issues:        p.Issues,
		CreatedAt:     now,
	}
	if err := out.Validate(); err != nil {
		return IssueSummary{}, err
	}
	return out, nil
}

// ReusableTurnState preserves an expert AI's turn thread and compressed memory across phases (COST-001).
type ReusableTurnState struct {
	ParticipantID string   `json:"participant_id"`
	TurnThreadID  string   `json:"turn_thread_id"`
	TurnCount     int      `json:"turn_count"`
	MemoryDigest  string   `json:"memory_digest"`
	ActiveClaims  []string `json:"active_claims,omitempty"`
}

// Reuse advances the expert's reusable turn state without resetting its thread identity.
func (s *ReusableTurnState) Reuse(digest string, newClaim string) {
	s.TurnCount++
	if digest != "" {
		s.MemoryDigest = digest
	}
	if newClaim != "" {
		s.ActiveClaims = append(s.ActiveClaims, newClaim)
	}
}

// Intervention captures a live user command to steer the forum without breaking session state.
type Intervention struct {
	ID            string           `json:"id"`
	SessionID     string           `json:"session_id,omitempty"`
	SchemaVersion string           `json:"schema_version,omitempty"`
	Kind          InterventionKind `json:"kind"`
	TargetID      string           `json:"target_id,omitempty"`
	Content       string           `json:"content,omitempty"`
	ToneOffset    int              `json:"tone_offset,omitempty"`
	Payload       map[string]any   `json:"payload,omitempty"`
	Timestamp     time.Time        `json:"timestamp,omitempty"`
}

// Validate checks DATA-001 invariants for an Intervention.
func (iv Intervention) Validate() error {
	if strings.TrimSpace(iv.ID) == "" || strings.TrimSpace(iv.SessionID) == "" {
		return errors.New("intervention requires id and session_id")
	}
	if iv.SchemaVersion != SchemaVersion {
		return errors.New("intervention schema_version must be " + SchemaVersion)
	}
	switch iv.Kind {
	case InterventionPause,
		InterventionResume,
		InterventionSelectSpeaker,
		InterventionInjectIssue,
		InterventionSummonGuest,
		InterventionDirectRebuttal,
		InterventionAdjustTone,
		InterventionInsertPhase,
		InterventionAdvancePhase,
		InterventionUserSpeech:
	default:
		return errors.New("unsupported intervention kind: " + string(iv.Kind))
	}
	if iv.Timestamp.IsZero() {
		return errors.New("intervention requires non-zero timestamp")
	}
	return nil
}

// StageChoreography translates a semantic speech act into 2D digital twin cues (TWIN-001).
type StageChoreography struct {
	SpotlightID string            `json:"spotlight_id"`
	FocusTarget string            `json:"focus_target,omitempty"`
	HeatDelta   int               `json:"heat_delta"`
	Reactions   map[string]string `json:"reactions,omitempty"`
}
