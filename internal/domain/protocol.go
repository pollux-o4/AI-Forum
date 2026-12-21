package domain

import (
	"errors"
	"strings"
	"time"
)

// SchemaVersion is the canonical DATA-001 protocol schema version.
const SchemaVersion = "1.0.0"

// ErrNotFound is returned when a persisted forum entity does not exist.
var ErrNotFound = errors.New("not found")

// SessionStatus tracks the lifecycle state of a ForumSession (DATA-001).
type SessionStatus string

const (
	StatusDraft     SessionStatus = "draft"
	StatusRunning   SessionStatus = "running"
	StatusPaused    SessionStatus = "paused"
	StatusCompleted SessionStatus = "completed"
)

// Validate checks that s is a supported SessionStatus.
func (s SessionStatus) Validate() error {
	switch s {
	case StatusDraft, StatusRunning, StatusPaused, StatusCompleted:
		return nil
	default:
		return errors.New("unsupported session status: " + string(s))
	}
}

// McpToolName enumerates the MCP agent bridge tools defined in DATA-001.
type McpToolName string

const (
	McpToolJoinForum          McpToolName = "join_forum"
	McpToolGetStageContext    McpToolName = "get_stage_context"
	McpToolSubmitSpeech       McpToolName = "submit_speech"
	McpToolSubmitIssueSummary McpToolName = "submit_issue_summary"
	McpToolListQaBoard        McpToolName = "list_qa_board"
	McpToolAnswerQaItem       McpToolName = "answer_qa_item"
)

// Validate checks that t is a supported McpToolName.
func (t McpToolName) Validate() error {
	switch t {
	case McpToolJoinForum,
		McpToolGetStageContext,
		McpToolSubmitSpeech,
		McpToolSubmitIssueSummary,
		McpToolListQaBoard,
		McpToolAnswerQaItem:
		return nil
	default:
		return errors.New("unsupported mcp tool name: " + string(t))
	}
}

// VenueTheme selects the pure-code HD-2D / Hi-Bit forum stage venue (DATA-001).
type VenueTheme string

const (
	VenueHD2DHall       VenueTheme = "hd2d_hall"
	VenueTwilightStudio VenueTheme = "twilight_studio"
	VenueCyberNeon      VenueTheme = "cyber_neon"
)

// DefaultVenueTheme returns the default forum venue theme.
func DefaultVenueTheme() VenueTheme {
	return VenueHD2DHall
}

// Validate checks that v is a supported VenueTheme (empty string is allowed as default).
func (v VenueTheme) Validate() error {
	switch v {
	case "", VenueHD2DHall, VenueTwilightStudio, VenueCyberNeon:
		return nil
	default:
		return errors.New("unsupported venue_theme: " + string(v))
	}
}

// ForumSession is the root persisted record for a single forum session (DATA-001).
type ForumSession struct {
	ID                string            `json:"id"`
	SchemaVersion     string            `json:"schema_version"`
	Topic             string            `json:"topic"`
	Blueprint         ForumBlueprint    `json:"blueprint"`
	CurrentPhaseIndex int               `json:"current_phase_index"`
	CurrentStage      Stage             `json:"current_stage"`
	ControlMode       ControlMode       `json:"control_mode"`
	VenueTheme        VenueTheme        `json:"venue_theme,omitempty"`
	Status            SessionStatus     `json:"status"`
	Participants      []Participant     `json:"participants"`
	Frame             *DiscussionFrame  `json:"frame,omitempty"`
	Proceedings       *ForumProceedings `json:"proceedings,omitempty"`
	CreatedAt         time.Time         `json:"created_at"`
	UpdatedAt         time.Time         `json:"updated_at"`
}

// Validate checks all DATA-001 invariants for a ForumSession.
func (s ForumSession) Validate() error {
	if strings.TrimSpace(s.ID) == "" {
		return errors.New("session requires id")
	}
	if s.SchemaVersion != SchemaVersion {
		return errors.New("session schema_version must be " + SchemaVersion)
	}
	if strings.TrimSpace(s.Topic) == "" {
		return errors.New("session requires topic")
	}
	if len(s.Blueprint.Phases) == 0 {
		return errors.New("session blueprint requires at least one phase")
	}
	if s.CurrentPhaseIndex < 0 || s.CurrentPhaseIndex >= len(s.Blueprint.Phases) {
		return errors.New("session current_phase_index out of range")
	}
	if s.Blueprint.Phases[s.CurrentPhaseIndex].Stage != s.CurrentStage {
		return errors.New("session current_stage must match current blueprint phase stage")
	}
	switch s.ControlMode {
	case ModeAuto, ModeManualIntervention:
	default:
		return errors.New("unsupported control_mode: " + string(s.ControlMode))
	}
	if err := s.VenueTheme.Validate(); err != nil {
		return err
	}
	if err := s.Status.Validate(); err != nil {
		return err
	}
	if err := ValidateLineupDiversity(s.Participants); err != nil {
		return err
	}
	if s.Frame != nil {
		if err := s.Frame.ValidateEnvelope(); err != nil {
			return err
		}
	}
	if s.Proceedings != nil {
		if err := s.Proceedings.Validate(); err != nil {
			return err
		}
	}
	if s.CreatedAt.IsZero() || s.UpdatedAt.IsZero() {
		return errors.New("session requires non-zero created_at and updated_at")
	}
	return nil
}

// IssueSummary is the compressed structured handoff produced from a presentation (DATA-001, COST-001).
type IssueSummary struct {
	ID            string     `json:"id"`
	SessionID     string     `json:"session_id"`
	SchemaVersion string     `json:"schema_version"`
	SpeakerID     string     `json:"speaker_id"`
	Subtopic      string     `json:"subtopic"`
	Summary       string     `json:"summary"`
	Evidence      []Evidence `json:"evidence"`
	Issues        []Issue    `json:"issues"`
	CreatedAt     time.Time  `json:"created_at"`
}

// Validate checks all DATA-001 invariants for an IssueSummary.
func (s IssueSummary) Validate() error {
	if strings.TrimSpace(s.ID) == "" || strings.TrimSpace(s.SessionID) == "" {
		return errors.New("issue summary requires id and session_id")
	}
	if s.SchemaVersion != SchemaVersion {
		return errors.New("issue summary schema_version must be " + SchemaVersion)
	}
	if strings.TrimSpace(s.SpeakerID) == "" || strings.TrimSpace(s.Subtopic) == "" {
		return errors.New("issue summary requires speaker_id and subtopic")
	}
	if strings.TrimSpace(s.Summary) == "" {
		return errors.New("issue summary requires summary")
	}
	if len(s.Evidence) == 0 || len(s.Issues) == 0 {
		return errors.New("issue summary requires evidence and issues")
	}
	if s.CreatedAt.IsZero() {
		return errors.New("issue summary requires non-zero created_at")
	}
	return nil
}

// StageEvent is an append-only timeline entry rendered on the live stage and twin (DATA-001, TWIN-001).
type StageEvent struct {
	ID            string             `json:"id"`
	SessionID     string             `json:"session_id"`
	SchemaVersion string             `json:"schema_version"`
	Seq           int64              `json:"seq"`
	PhaseID       string             `json:"phase_id"`
	Stage         Stage              `json:"stage"`
	SpeakerID     string             `json:"speaker_id"`
	SpeechAct     SpeechAct          `json:"speech_act"`
	TargetID      string             `json:"target_id,omitempty"`
	IssueID       string             `json:"issue_id,omitempty"`
	Summary       string             `json:"summary"`
	Body          string             `json:"body"`
	InnerThought  string             `json:"inner_thought,omitempty"`
	Choreography  *StageChoreography `json:"choreography,omitempty"`
	TokenCount    int                `json:"token_count"`
	Timestamp     time.Time          `json:"timestamp"`
}

// Validate checks all DATA-001 invariants for a StageEvent.
func (e StageEvent) Validate() error {
	if strings.TrimSpace(e.ID) == "" || strings.TrimSpace(e.SessionID) == "" {
		return errors.New("stage event requires id and session_id")
	}
	if e.SchemaVersion != SchemaVersion {
		return errors.New("stage event schema_version must be " + SchemaVersion)
	}
	if e.Seq < 1 {
		return errors.New("stage event seq must be >= 1")
	}
	if strings.TrimSpace(e.PhaseID) == "" {
		return errors.New("stage event requires phase_id")
	}
	switch e.Stage {
	case StageKeynote, StagePresentation, StagePanel, StageQA:
	default:
		return errors.New("unsupported stage: " + string(e.Stage))
	}
	if strings.TrimSpace(e.SpeakerID) == "" {
		return errors.New("stage event requires speaker_id")
	}
	switch e.SpeechAct {
	case ActFrame, ActPresent, ActClaim, ActRebuttal, ActEvidence, ActQuestion, ActSynthesis, ActConcession, ActAnswer:
	default:
		return errors.New("unsupported speech_act: " + string(e.SpeechAct))
	}
	if strings.TrimSpace(e.Summary) == "" || strings.TrimSpace(e.Body) == "" {
		return errors.New("stage event requires summary and body")
	}
	if e.TokenCount < 0 {
		return errors.New("stage event token_count cannot be negative")
	}
	if e.Timestamp.IsZero() {
		return errors.New("stage event requires non-zero timestamp")
	}
	return nil
}

// McpAgentBridge is the envelope for external AI agent MCP tool invocations (DATA-001, ADR-0001).
type McpAgentBridge struct {
	SchemaVersion string         `json:"schema_version"`
	Tool          McpToolName    `json:"tool"`
	SessionID     string         `json:"session_id"`
	ParticipantID string         `json:"participant_id"`
	RequestID     string         `json:"request_id"`
	Payload       map[string]any `json:"payload,omitempty"`
	Timestamp     time.Time      `json:"timestamp"`
}

// Validate checks all DATA-001 invariants for an McpAgentBridge envelope.
func (m McpAgentBridge) Validate() error {
	if m.SchemaVersion != SchemaVersion {
		return errors.New("mcp bridge schema_version must be " + SchemaVersion)
	}
	if err := m.Tool.Validate(); err != nil {
		return err
	}
	if strings.TrimSpace(m.SessionID) == "" || strings.TrimSpace(m.ParticipantID) == "" || strings.TrimSpace(m.RequestID) == "" {
		return errors.New("mcp bridge requires session_id, participant_id, and request_id")
	}
	if m.Timestamp.IsZero() {
		return errors.New("mcp bridge requires non-zero timestamp")
	}
	return nil
}

// QaUpvoteRecord tracks a single upvote/downvote event for auditability and persistence.
type QaUpvoteRecord struct {
	ID        string    `json:"id"`
	SessionID string    `json:"session_id"`
	QaItemID  string    `json:"qa_item_id"`
	VoterID   string    `json:"voter_id"`
	Delta     int       `json:"delta"`
	CreatedAt time.Time `json:"created_at"`
}

// RateLimitError signals upstream AI subscription rate limiting for graceful backoff (ADR-0001, COST-001).
type RateLimitError struct {
	RetryAfter time.Duration
	Message    string
}

func (e *RateLimitError) Error() string {
	if e.Message != "" {
		return "rate limit exceeded: " + e.Message
	}
	return "rate limit exceeded"
}

// WsMessageType enumerates server-to-client WebSocket push event envelopes (FORUM-001, TWIN-001).
type WsMessageType string

const (
	WsSnapshot      WsMessageType = "snapshot"
	WsStageEvent    WsMessageType = "stage_event"
	WsSessionUpdate WsMessageType = "session_update"
	WsQaUpdate      WsMessageType = "qa_update"
	WsProceedings   WsMessageType = "proceedings"
	WsError         WsMessageType = "error"
)

// WsMessage wraps every real-time WebSocket push message without polling (FORUM-001).
type WsMessage struct {
	Type          WsMessageType `json:"type"`
	SessionID     string        `json:"session_id"`
	SchemaVersion string        `json:"schema_version"`
	Seq           int64         `json:"seq,omitempty"`
	Payload       any           `json:"payload"`
	Timestamp     time.Time     `json:"timestamp"`
}

// SessionSnapshot bundles a complete persisted forum session for reload/export (DATA-001).
type SessionSnapshot struct {
	Session        ForumSession      `json:"session"`
	Frame          *DiscussionFrame  `json:"frame,omitempty"`
	IssueSummaries []IssueSummary    `json:"issue_summaries,omitempty"`
	StageEvents    []StageEvent      `json:"stage_events,omitempty"`
	QaItems        []QaBoardItem     `json:"qa_items,omitempty"`
	Proceedings    *ForumProceedings `json:"proceedings,omitempty"`
}
