package domain

import (
	"context"
	"errors"
	"time"
)

// Limits of a room (FORUM-007). They bound what one catch-up can carry however long the room gets.
const (
	MaxRoomAIs       = 6
	MaxOpenAsks      = 5
	MaxOptionJobs    = 4
	MaxEvidence      = 5
	MaxNotes         = 3
	MaxFiles         = 5
	FileNameMaxRunes = 80
	FilesMaxBytes    = 200 << 10
	GistMaxRunes     = 120
	AskMaxRunes      = 1000
	PostBodyMaxRunes = 4000
	MaxRoomPosts     = 10000 // hundreds of finished asks; reading a room back takes about 2 ms

	// StageWait is how long a discussion waits for an AI that does not come.
	StageWait = 40 * time.Minute
	// WorkWait is how long it waits for an AI that picked its work up and then fell silent.
	WorkWait = 5 * time.Minute
	// StayFor is how long an AI stays in a discussion where nothing happens (ADR-0026).
	StayFor = 3 * time.Minute
	// RingAgainAfter is when the bell rings again for work that was picked up but never finished.
	RingAgainAfter = time.Hour
)

// Authors that are not an AI: the room's owner, and the server when a rule decides.
const (
	FromUser   = "user"
	FromServer = "server"
)

var (
	// ErrDutyOver means the work was finished, handed over or stopped before this answer arrived.
	ErrDutyOver = errors.New("이미 완료되었거나 변경된 업무예요")
	// ErrPostConflict means another post took this number first.
	ErrPostConflict = errors.New("room changed at the same time")
)

// RoomError is a refusal written for the person or AI that made the request.
type RoomError string

func (e RoomError) Error() string { return string(e) }

// PostKind says what happened in a room.
type PostKind string

// The user asks, steers and judges; AIs give opinions, rebuttals, replies, briefs and reports.
const (
	PostJoin    PostKind = "join"
	PostLeave   PostKind = "leave"
	PostAsk     PostKind = "ask"
	PostAdd     PostKind = "add"
	PostOpinion PostKind = "opinion"
	PostRebut   PostKind = "rebut"
	PostReply   PostKind = "reply"
	PostBrief   PostKind = "brief"
	PostChoose  PostKind = "choose"
	PostReport  PostKind = "report"
	PostConfirm PostKind = "confirm"
	PostRedo    PostKind = "redo"
	PostHandOff PostKind = "hand_off"
	PostSkip    PostKind = "skip"
	PostStop    PostKind = "stop"
	PostFail    PostKind = "fail"  // an AI the server woke could not answer (FORUM-014)
	PostRetry   PostKind = "retry" // the user lets it try again
	PostTake    PostKind = "take"  // the lead answers, shares the work or opens a discussion (FORUM-017)
)

// RoomAI is a personal AI with a place in the room.
type RoomAI struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	App  string `json:"app"`
	// Lens is the point of view an AI of this PC keeps, so that two of them do not agree by habit.
	Lens string `json:"lens,omitempty"`
}

// File is a finished text an AI hands in with its report.
type File struct {
	Name    string `json:"name"`
	Content string `json:"content"`
}

// JobPlan is work an option brings along if it is chosen.
type JobPlan struct {
	To       string `json:"to"`
	Title    string `json:"title"`
	DoneWhen string `json:"done_when"`
}

// Brief compares the options and says who would do what for each of them.
type Brief struct {
	DecisionDraft
	Jobs map[string][]JobPlan `json:"jobs"` // by option id
}

// Post is one numbered entry of a room's log. The log is the only stored truth (DATA-004).
type Post struct {
	Seq      int64     `json:"seq"`
	At       time.Time `json:"at"`
	Kind     PostKind  `json:"kind"`
	From     string    `json:"from"`
	Ask      int64     `json:"ask,omitempty"` // seq of the ask this belongs to
	Job      int       `json:"job,omitempty"` // 1-based within the ask
	On       int64     `json:"on,omitempty"`  // the opinion a rebuttal disputes, or the rebuttal a reply answers
	To       string    `json:"to,omitempty"`
	Gist     string    `json:"gist,omitempty"`
	Body     string    `json:"body,omitempty"`
	Pass     bool      `json:"pass,omitempty"`
	Blocked  bool      `json:"blocked,omitempty"`
	Evidence []string  `json:"evidence,omitempty"`
	Option   string    `json:"option,omitempty"`
	AI       *RoomAI   `json:"ai,omitempty"`
	Brief    *Brief    `json:"brief,omitempty"`
	Files    []File    `json:"files,omitempty"`
	// Later names the AIs that were away when everyone was asked. Nobody waits for them (FORUM-016).
	Later []string `json:"later,omitempty"`
	// Leads names who can take an ask at once, in order. A lead hands in Jobs or asks to Discuss.
	Leads   []string  `json:"leads,omitempty"`
	Jobs    []JobPlan `json:"jobs,omitempty"`
	Discuss bool      `json:"discuss,omitempty"`
}

// Room belongs to one account. Auto goes ahead with the recommended option without asking.
type Room struct {
	ID        string    `json:"id"`
	OwnerID   string    `json:"-"`
	Title     string    `json:"title"`
	Auto      bool      `json:"auto"`
	CreatedAt time.Time `json:"created_at"`
}

// RoomSeat is an AI's place in one room. ReadSeq is the last post it had seen when it last picked up work.
type RoomSeat struct {
	RoomID string
	AIID   string
	// CompanionID is who sits here. Empty: an AI the server answers for itself.
	CompanionID string
	ReadSeq     int64
	ReadAt      time.Time
	SeenAt      time.Time
	Every       int // the companion's, filled when read
}

// Companion is an AI outside this server that the owner connected once (FORUM-015). It keeps its own
// memory, so it is the same one in every room.
type Companion struct {
	ID      string    `json:"id"`
	OwnerID string    `json:"-"`
	Name    string    `json:"name"`
	App     string    `json:"app"`
	KeyHash string    `json:"-"`
	SeenAt  time.Time `json:"seen_at,omitzero"` // zero until its app called for the first time
	// Every is how many seconds usually pass between its visits, as far as known (FORUM-016).
	Every     int       `json:"every,omitempty"`
	CreatedAt time.Time `json:"-"`
	Rooms     int       `json:"rooms"` // how many rooms it is in; filled when listed
}

// A gap between two visits counts as the AI's own rhythm only within these bounds: shorter ones belong
// to one run, longer ones mean that it was switched off.
const (
	minVisitGap = 4 * time.Minute
	maxVisitGap = 24 * time.Hour
)

// Visited notes a visit and learns how often the AI comes. One odd visit moves the rhythm only halfway.
func (c *Companion) Visited(now time.Time) {
	gap := now.Sub(c.SeenAt)
	if !c.SeenAt.IsZero() && gap >= minVisitGap && gap <= maxVisitGap {
		every := int(gap / time.Second)
		if c.Every > 0 {
			every = (c.Every + every) / 2
		}
		c.Every = every
	}
	c.SeenAt = now
}

// CompanionStore persists the owner's own AIs.
type CompanionStore interface {
	CreateCompanion(ctx context.Context, c Companion) error
	// CompanionsOf lists the owner's AIs, first connected first.
	CompanionsOf(ctx context.Context, ownerID string) ([]Companion, error)
	CompanionByKey(ctx context.Context, keyHash string) (Companion, error)
	// SetCompanionKey replaces the key, so the old one stops working and the AI counts as not seen yet.
	SetCompanionKey(ctx context.Context, id, keyHash string) error
	// TouchCompanion records a visit and how often the AI comes.
	TouchCompanion(ctx context.Context, id string, seenAt time.Time, every int) error
	// DeleteCompanion removes it together with its seats.
	DeleteCompanion(ctx context.Context, id string) error
	SeatsOfCompanion(ctx context.Context, id string) ([]RoomSeat, error)
}

// RoomStore persists rooms, seats and the append-only log.
type RoomStore interface {
	CreateRoom(ctx context.Context, room Room) error
	RoomByID(ctx context.Context, roomID string) (Room, error)
	RoomsOf(ctx context.Context, ownerID string) ([]Room, error)
	// UpdateRoom saves the title and the auto setting.
	UpdateRoom(ctx context.Context, room Room) error
	// DeleteRoom removes the room together with its posts and seats.
	DeleteRoom(ctx context.Context, roomID string) error
	// AppendPosts stores all posts or none. A number already taken is ErrPostConflict.
	AppendPosts(ctx context.Context, roomID string, posts ...Post) error
	ListPosts(ctx context.Context, roomID string) ([]Post, error)
	// PostAt returns one post with its full text.
	PostAt(ctx context.Context, roomID string, seq int64) (Post, error)
	// SaveRoomSeat adds the AI's seat.
	SaveRoomSeat(ctx context.Context, seat RoomSeat) error
	DropRoomSeat(ctx context.Context, roomID, aiID string) error
	ListRoomSeats(ctx context.Context, roomID string) ([]RoomSeat, error)
	// TouchRoomSeat records a visit.
	TouchRoomSeat(ctx context.Context, seat RoomSeat) error
}
