package domain

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"time"
)

// SpeechTurn is a structured contribution produced by an AgentDriver.
type SpeechTurn struct {
	SpeakerID    string      `json:"speaker_id"`
	Act          SpeechAct   `json:"act"`
	Summary      string      `json:"summary"`
	Body         string      `json:"body"`
	InnerThought string      `json:"inner_thought,omitempty"`
	IssueID      string      `json:"issue_id,omitempty"` // the point it is about; the server sets it
	Evidence     []Evidence  `json:"evidence,omitempty"`
	NewIssues    []Issue     `json:"new_issues,omitempty"`
	TargetID     string      `json:"target_id,omitempty"`
	TokenCount   int         `json:"token_count,omitempty"`
	Artifact     ArtifactKey `json:"artifact,omitempty"`
}

// TurnContext supplies only the minimal structured context required for a turn (COST-001).
// During blind-parallel presentations, RecentTurns is intentionally omitted to prevent conformity bias.
// Own is the speaker's memory and Board what the forum has worked out; both come from the record.
type TurnContext struct {
	SessionID    string           `json:"session_id"`
	Engine       Engine           `json:"-"`
	Topic        string           `json:"topic"`
	Phase        PhaseSpec        `json:"phase"`
	Speaker      Participant      `json:"speaker"`
	Own          *OwnWords        `json:"own_words,omitempty"`
	Frame        *DiscussionFrame `json:"frame,omitempty"`
	Board        Board            `json:"board,omitempty"`
	Focus        *Point           `json:"focus,omitempty"` // the point to take up now
	RecentTurns  []SpeechTurn     `json:"recent_turns,omitempty"`
	Intervention *Intervention    `json:"intervention,omitempty"`
}

// AgentDriver writes one speech: a scripted demo, a hosted model or an invited guest (ADR-0015).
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
	SessionSpaces(ctx context.Context, ownerID string) ([]Space, error)
	DeleteSession(ctx context.Context, sessionID string) error
	SaveDiscussionFrame(ctx context.Context, frame DiscussionFrame) error
	AppendStageEvent(ctx context.Context, event StageEvent) error
	ListStageEvents(ctx context.Context, sessionID string, afterSeq int64) ([]StageEvent, error)
	SaveQaItems(ctx context.Context, items ...QaBoardItem) error
	GetQaItem(ctx context.Context, sessionID, qaItemID string) (QaBoardItem, error)
	AddQaContribution(ctx context.Context, sessionID, qaItemID string, contrib AudienceContribution) error
	RecordQaUpvote(ctx context.Context, rec QaUpvoteRecord) (int, error)
	SaveProceedings(ctx context.Context, proceedings ForumProceedings) error
	LoadSessionSnapshot(ctx context.Context, sessionID string) (SessionSnapshot, error)
}

// Prompt asks a hosted model for one JSON object matching Schema.
type Prompt struct {
	Engine Engine
	// Seat keeps one speaker on one provider and spreads different speakers over all of them.
	Seat      int
	System    string
	User      string
	Schema    json.RawMessage
	MaxTokens int
	// Offline says that everything needed is in the prompt, so searching the web would only cost time.
	Offline bool
}

// Completion is a model's JSON answer and what it cost.
type Completion struct {
	JSON   json.RawMessage
	Tokens int
}

// Completer calls a hosted model (ADR-0015).
type Completer interface {
	Complete(ctx context.Context, prompt Prompt) (Completion, error)
}

// Reservation asks for credits. Ref makes it idempotent: the same work is never charged twice.
type Reservation struct {
	AccountID string
	Ref       string
	Cost      int
	Limit     int
	Since     time.Time
	// PoolLimit caps what all free accounts together may spend since PoolSince. 0 means no cap.
	PoolLimit int
	PoolSince time.Time
	At        time.Time
}

// AccountStore persists accounts, their access keys and the credit ledger (DATA-003).
type AccountStore interface {
	// CreateAccount stores the account and its first key. The very first account adopts forums
	// made before accounts existed.
	CreateAccount(ctx context.Context, account Account, keyHash string) error
	AddKey(ctx context.Context, accountID, keyHash string, at time.Time) error
	AccountByID(ctx context.Context, accountID string) (Account, error)
	AccountByKey(ctx context.Context, keyHash string) (Account, error)
	// ChangePlan records the state of one subscription, unless a newer one is known, and gives the
	// account the best plan among all of its subscriptions.
	ChangePlan(ctx context.Context, change PlanChange) error
	// Reserve atomically records the cost, or returns ErrAllowanceSpent or ErrServiceBusy.
	Reserve(ctx context.Context, r Reservation) error
	Refund(ctx context.Context, accountID, ref string) error
	CreditsUsed(ctx context.Context, accountID string, since time.Time) (int, error)
	// AdoptIdentity ties the identity to the current account, or finds the account that already has it.
	// In the second case the forums, rooms and analyses of a free account without any identity move
	// there, so nothing made before signing in is lost. All of it happens or none of it.
	AdoptIdentity(ctx context.Context, currentID string, id Identity, at time.Time) (Account, error)
	SaveAnalysis(ctx context.Context, analysis Analysis) error
	ListAnalyses(ctx context.Context, ownerID string) ([]Analysis, error)
	DeleteAnalysis(ctx context.Context, ownerID, id string) error
}

// AccountDeleter ends an account (FORUM-011).
type AccountDeleter interface {
	// DeleteAccount removes the account and everything that names it, all or nothing. What it spent
	// stays without an owner, so the daily free pool does not refill. Its identities wait for removal.
	DeleteAccount(ctx context.Context, accountID string) error
}

// PlanChange is a verified event from the payment provider.
type PlanChange struct {
	AccountID       string
	SubscriptionRef string
	Plan            PlanID // free once the subscription stopped
	BillingRef      string
	At              time.Time
}

// BillingGateway is the payment provider (ADR-0016).
type BillingGateway interface {
	CheckoutURL(ctx context.Context, account Account, plan PlanID) (string, error)
	PortalURL(ctx context.Context, account Account) (string, error)
	// ParseEvent verifies the signature. ok is false for genuine events that do not change a plan.
	ParseEvent(header http.Header, body []byte) (change PlanChange, ok bool, err error)
}

// Identity is a person confirmed by a sign-in provider (ADR-0018).
type Identity struct {
	Subject string // the provider's permanent id
	Email   string // for display only; may be empty
}

// IdentityProvider confirms who someone is. The flow is OAuth with PKCE: the verifier never leaves
// the server and the browser's HttpOnly cookie.
type IdentityProvider interface {
	// Methods lists the enabled sign-in buttons, such as "kakao" and "google".
	Methods() []string
	StartURL(method, returnURL, challenge string) (string, error)
	Exchange(ctx context.Context, code, verifier string) (Identity, error)
}

// ErrIdentityLeaving refuses a sign-in while the same identity is being deleted.
var ErrIdentityLeaving = errors.New("identity is being deleted")

// IdentityRemovalQueue holds the identities of deleted accounts until the provider has deleted them.
type IdentityRemovalQueue interface {
	PendingRemovals(ctx context.Context) ([]string, error)
	// StartRemoval reports whether the removal is still wanted. AdoptIdentity cancels one that has not
	// started, and returns ErrIdentityLeaving for one that has.
	StartRemoval(ctx context.Context, subject string) (bool, error)
	FinishRemoval(ctx context.Context, subject string) error
}

// IdentityRemover deletes a person at the sign-in provider. Both steps may be repeated.
type IdentityRemover interface {
	// Disconnect ends the connection to the social account. Signing in again restores it.
	Disconnect(ctx context.Context, subject string) error
	// DeleteUser cannot be undone.
	DeleteUser(ctx context.Context, subject string) error
}

// Seat is a speaker's place taken by a guest who brings their own AI (FORUM-005).
type Seat struct {
	SessionID     string
	ParticipantID string
	GuestName     string
	KeyHash       string
	CreatedAt     time.Time
}

// SeatStore persists invitations and the seats guests took.
type SeatStore interface {
	// SaveInvite replaces the session's previous invitation.
	SaveInvite(ctx context.Context, sessionID, inviteHash string, expires time.Time) error
	SessionByInvite(ctx context.Context, inviteHash string, now time.Time) (string, error)
	// TakeSeat returns ErrSeatTaken if another guest already has the seat.
	TakeSeat(ctx context.Context, seat Seat) error
	LeaveSeat(ctx context.Context, keyHash string) error
	SeatByKey(ctx context.Context, keyHash string) (Seat, error)
	ListSeats(ctx context.Context, sessionID string) ([]Seat, error)
}
