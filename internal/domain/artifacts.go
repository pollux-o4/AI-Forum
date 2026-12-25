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
	Carried       *Carried    `json:"carried,omitempty"`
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

// OwnWords is what a speaker already said in this forum. Hosted models remember nothing between calls (COST-001).
type OwnWords struct {
	Turns int      `json:"turns"`
	Said  []string `json:"said"` // summaries, oldest first
}

const maxOwnWords = 8

// WordsOf collects the speaker's own words from the speeches on record, or nil before the first one.
func WordsOf(events []StageEvent, speakerID string) *OwnWords {
	var w OwnWords
	for _, ev := range events {
		if ev.SpeakerID == speakerID {
			w.Turns++
			w.Said = append(w.Said, ev.Summary)
		}
	}
	if w.Turns == 0 {
		return nil
	}
	w.Said = w.Said[max(0, len(w.Said)-maxOwnWords):]
	return &w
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
