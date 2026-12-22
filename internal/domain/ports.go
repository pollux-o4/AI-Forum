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

// ForumStore is the persistence outbound port for DATA-001 forum records.
type ForumStore interface {
	SaveSession(ctx context.Context, session ForumSession) error
	GetSession(ctx context.Context, sessionID string) (ForumSession, error)
	ListSessions(ctx context.Context) ([]ForumSession, error)
	SaveDiscussionFrame(ctx context.Context, frame DiscussionFrame) error
	SaveIssueSummary(ctx context.Context, summary IssueSummary) error
	AppendStageEvent(ctx context.Context, event StageEvent) error
	ListStageEvents(ctx context.Context, sessionID string, afterSeq int64) ([]StageEvent, error)
	SaveQaItems(ctx context.Context, items ...QaBoardItem) error
	GetQaItem(ctx context.Context, sessionID, qaItemID string) (QaBoardItem, error)
	AddQaContribution(ctx context.Context, sessionID, qaItemID string, contrib AudienceContribution) error
	RecordQaUpvote(ctx context.Context, rec QaUpvoteRecord) (int, error)
	SaveProceedings(ctx context.Context, proceedings ForumProceedings) error
	LoadSessionSnapshot(ctx context.Context, sessionID string) (SessionSnapshot, error)
}
