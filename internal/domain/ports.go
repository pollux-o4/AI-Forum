package domain

import "context"

// SpeechTurn is a structured contribution produced by an AgentDriver (MCP or Mock).
type SpeechTurn struct {
	SpeakerID    string      `json:"speaker_id"`
	Act          SpeechAct   `json:"act"`
	Summary      string      `json:"summary"`
	Body         string      `json:"body"`
	InnerThought string      `json:"inner_thought,omitempty"`
	IssueIDs     []string    `json:"issue_ids,omitempty"`
	Evidence     []Evidence  `json:"evidence,omitempty"`
	NewIssues    []Issue     `json:"new_issues,omitempty"`
	TargetID     string      `json:"target_id,omitempty"`
	TokenCount   int         `json:"token_count,omitempty"`
	Artifact     ArtifactKey `json:"artifact,omitempty"`
}

// TurnContext supplies only the minimal structured context required for a turn (COST-001).
// During blind-parallel presentations, RecentTurns is intentionally omitted to prevent conformity bias.
// TurnState carries the expert AI's reusable turn thread across presentation, panel, and Q&A.
type TurnContext struct {
	SessionID    string             `json:"session_id"`
	Topic        string             `json:"topic"`
	Phase        PhaseSpec          `json:"phase"`
	Speaker      Participant        `json:"speaker"`
	TurnState    *ReusableTurnState `json:"turn_state,omitempty"`
	Frame        *DiscussionFrame   `json:"frame,omitempty"`
	KnownIssues  []Issue            `json:"known_issues,omitempty"`
	RecentTurns  []SpeechTurn       `json:"recent_turns,omitempty"`
	Intervention *Intervention      `json:"intervention,omitempty"`
}

// AgentDriver is the outbound port implemented by MCP (ADR-0001) or local Mock adapters.
type AgentDriver interface {
	GenerateTurn(ctx context.Context, req TurnContext) (SpeechTurn, error)
}

// ChoreographyTranslator translates domain turns into digital twin stage cues (TWIN-001).
type ChoreographyTranslator interface {
	Translate(turn SpeechTurn, participants []Participant) StageChoreography
}

// EventBroadcaster pushes live stage events without client or agent polling (FORUM-001, COST-001).
type EventBroadcaster interface {
	Publish(sessionID string, payload any)
}
