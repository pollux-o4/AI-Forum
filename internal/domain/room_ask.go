package domain

import (
	"slices"
	"time"
)

// AskStage is how far one ask has come.
type AskStage string

const (
	AskLead    AskStage = "lead" // one AI is finding out what this needs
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
	After    bool     `json:"after,omitempty"` // said after the brief, by an AI that came later
	More     bool     `json:"more,omitempty"`  // there is a longer text behind the summary
	On       int64    `json:"on,omitempty"`    // the opinion it disputes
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
	Text     string    `json:"text,omitempty"` // the whole answer when it is short
	More     bool      `json:"more,omitempty"` // there is a longer text to ask for
	Evidence []string  `json:"evidence,omitempty"`
	Files    []string  `json:"files,omitempty"` // names; the report has the texts
	// Failed is a job that is blocked only because no answer came: trying again is enough.
	Failed bool `json:"failed,omitempty"`
	// Combines is the last job of shared work: one result out of the parts.
	Combines bool `json:"combines,omitempty"`
}

// Ask is one request of the user and everything that came of it.
type Ask struct {
	Seq     int64     `json:"seq"`
	At      time.Time `json:"at"`
	Text    string    `json:"text"`
	Notes   []string  `json:"notes,omitempty"`
	Stage   AskStage  `json:"stage"`
	StageAt time.Time `json:"stage_at"`
	Since   int64     `json:"-"` // the post that opened the stage, or the user's latest note
	Moved   int64     `json:"-"` // the last post that changed anything here
	Crew    []string  `json:"crew,omitempty"`
	// Lead took this ask, and Says is what it told the user when others help (FORUM-017).
	Lead string `json:"lead,omitempty"`
	Says *Voice `json:"says,omitempty"`
	// Named is the AI the user called although it is away.
	Named string `json:"named,omitempty"`
	// Later lists the AIs nobody waits for, whose view is still welcome (FORUM-016).
	Later     []string  `json:"later,omitempty"`
	Opinions  []Voice   `json:"opinions,omitempty"`
	Rebuts    []Voice   `json:"rebuts,omitempty"`
	Points    Board     `json:"points,omitempty"` // what is in dispute, raised by the rebuttals
	Organizer string    `json:"organizer,omitempty"`
	Decision  *Decision `json:"decision,omitempty"`
	Chosen    string    `json:"chosen,omitempty"`
	Jobs      []Job     `json:"jobs,omitempty"`
	Stopped   bool      `json:"stopped,omitempty"`
	// Troubles says which AIs could not answer, and why.
	Troubles []Voice `json:"troubles,omitempty"`
	// Stuck means that nobody is left to answer this stage. What was said so far waits for a retry.
	Stuck bool `json:"stuck,omitempty"`
	// Plans says who would do what for each option. It is there only while the user is choosing.
	Plans map[string][]JobPlan `json:"plans,omitempty"`
	// Yours is derived for display: true when the ask waits for the owner's answer.
	Yours bool `json:"yours,omitempty"`

	leads []string // who can take this ask, in order
	away  []string // who was not here when it was asked

	// When something became known to the crew, which can be later than when it was written.
	heard   int64 // opinions
	argued  int64 // rebuttals
	noted   int64 // the user's latest note
	picked  int64 // the user's choice
	briefed int64 // the brief
}

// NeedsOwner reports whether this ask is waiting for the owner to choose, confirm or unblock.
func (a *Ask) NeedsOwner() bool {
	if a.Stuck || a.Stage == AskChoose {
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
