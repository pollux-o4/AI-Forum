package domain

import (
	"slices"
	"time"
)

// AskStage is how far one ask has come.
type AskStage string

const (
	AskOpinion AskStage = "opinion"
	AskRebut   AskStage = "rebut"
	AskReply   AskStage = "reply"
	AskBrief   AskStage = "brief"
	AskChoose  AskStage = "choose"
	AskWork    AskStage = "work"
	AskClosed  AskStage = "closed"
)

// JobStatus is the state of one piece of work.
type JobStatus string

const (
	JobAssigned JobStatus = "assigned"
	JobBlocked  JobStatus = "blocked"
	JobReported JobStatus = "reported"
	JobDone     JobStatus = "done"
)

// Voice is what one AI said in a stage, by its summary; Seq finds the full text.
type Voice struct {
	AI       string   `json:"ai"`
	Seq      int64    `json:"seq"`
	Gist     string   `json:"gist"`
	Pass     bool     `json:"pass,omitempty"`
	More     bool     `json:"more,omitempty"` // there is a longer text behind the summary
	On       int64    `json:"on,omitempty"`   // the opinion it disputes
	Evidence []string `json:"evidence,omitempty"`
}

// Job is work owned by one AI. Round grows each time it goes back to an owner.
type Job struct {
	JobPlan
	Status   JobStatus `json:"status"`
	Round    int       `json:"round"`
	Since    int64     `json:"since"` // the post that put it in the owner's hands
	Redo     string    `json:"redo,omitempty"`
	Gist     string    `json:"gist,omitempty"`
	Report   int64     `json:"report,omitempty"`
	More     bool      `json:"more,omitempty"`
	Evidence []string  `json:"evidence,omitempty"`
}

// Ask is one request of the user and everything that came of it.
type Ask struct {
	Seq       int64     `json:"seq"`
	At        time.Time `json:"at"`
	Text      string    `json:"text"`
	Notes     []string  `json:"notes,omitempty"`
	Stage     AskStage  `json:"stage"`
	StageAt   time.Time `json:"stage_at"`
	Since     int64     `json:"-"` // the post that opened the stage, or the user's latest note
	Moved     int64     `json:"-"` // the last post that changed anything here
	Crew      []string  `json:"crew,omitempty"`
	Opinions  []Voice   `json:"opinions,omitempty"`
	Rebuts    []Voice   `json:"rebuts,omitempty"`
	Points    Board     `json:"points,omitempty"` // what is in dispute, raised by the rebuttals
	Organizer string    `json:"organizer,omitempty"`
	Decision  *Decision `json:"decision,omitempty"`
	Chosen    string    `json:"chosen,omitempty"`
	Jobs      []Job     `json:"jobs,omitempty"`
	Stopped   bool      `json:"stopped,omitempty"`
	// Plans says who would do what for each option. It is there only while the user is choosing.
	Plans map[string][]JobPlan `json:"plans,omitempty"`
	// Yours is derived for display: true when the ask waits for the owner's answer.
	Yours bool `json:"yours,omitempty"`

	// When something became known to the crew, which can be later than when it was written.
	heard  int64 // opinions
	argued int64 // rebuttals
	noted  int64 // the user's latest note
	picked int64 // the user's choice

	late []string // went on without them; their opinion is still welcome
}

// NeedsOwner reports whether this ask is waiting for the owner to choose, confirm or unblock.
func (a *Ask) NeedsOwner() bool {
	if a.Stage == AskChoose {
		return true
	}
	if a.Stage != AskWork {
		return false
	}
	return slices.ContainsFunc(a.Jobs, func(j Job) bool {
		return j.Status == JobBlocked || j.Status == JobReported
	})
}

// Clone copies the ask so that a reader never sees a later change. Decisions and voices are never
// changed in place, only the jobs are.
func (a *Ask) Clone() *Ask {
	c := *a
	c.Jobs = slices.Clone(a.Jobs)
	return &c
}
