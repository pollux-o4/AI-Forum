package domain

import (
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"
)

// DutyKind is what an AI is asked to do.
type DutyKind string

const (
	DutyOpinion  DutyKind = "opinion"
	DutyRebut    DutyKind = "rebut"
	DutyOrganize DutyKind = "organize"
	DutyJob      DutyKind = "job"
)

// Duty is the only reason to wake an AI (FORUM-007). Duties are derived from the state, never stored.
type Duty struct {
	Kind  DutyKind
	Ask   int64
	Job   int // 1-based; DutyJob only
	Round int
	Since int64 // the post that made it due
}

// ID names the duty. A job handed back gets a new id, so a late retry cannot answer the new round.
func (d Duty) ID() string {
	if d.Kind != DutyJob {
		return fmt.Sprintf("%d.%s", d.Ask, d.Kind)
	}
	return fmt.Sprintf("%d.job.%d.%d", d.Ask, d.Job, d.Round)
}

// ParseDutyID reads an id made by Duty.ID.
func ParseDutyID(id string) (Duty, bool) {
	parts := strings.Split(id, ".")
	ask, err := strconv.ParseInt(parts[0], 10, 64)
	if err != nil || len(parts) < 2 {
		return Duty{}, false
	}
	d := Duty{Kind: DutyKind(parts[1]), Ask: ask}
	switch {
	case d.Kind == DutyJob && len(parts) == 4:
		var jobErr, roundErr error
		d.Job, jobErr = strconv.Atoi(parts[2])
		d.Round, roundErr = strconv.Atoi(parts[3])
		return d, jobErr == nil && roundErr == nil
	case len(parts) == 2:
		return d, d.Kind == DutyOpinion || d.Kind == DutyRebut || d.Kind == DutyOrganize
	}
	return Duty{}, false
}

var stageDuty = map[AskStage]DutyKind{AskOpinion: DutyOpinion, AskRebut: DutyRebut, AskBrief: DutyOrganize}

// Duties lists what the AI owes now, oldest ask first.
func (s *RoomState) Duties(ai string) []Duty {
	var out []Duty
	for _, a := range s.open {
		if a.owes(ai) {
			out = append(out, Duty{Kind: stageDuty[a.Stage], Ask: a.Seq, Since: a.Since})
		}
		for i, j := range a.Jobs {
			if j.To == ai && j.Status == JobAssigned {
				out = append(out, Duty{Kind: DutyJob, Ask: a.Seq, Job: i + 1, Round: j.Round, Since: j.Since})
			}
		}
	}
	return out
}

// Rings reports whether the bell should wake the AI of this seat: work it has not picked up yet, or
// work it picked up long ago and never finished.
func (s *RoomState) Rings(seat RoomSeat, now time.Time) bool {
	duties := s.Duties(seat.AIID)
	if len(duties) == 0 {
		return false
	}
	return !now.Before(seat.ReadAt.Add(RingAgainAfter)) ||
		slices.ContainsFunc(duties, func(d Duty) bool { return d.Since > seat.ReadSeq })
}

// Line is another AI's point in one sentence. Post finds the full text when it is needed.
type Line struct {
	From string `json:"from"`
	Gist string `json:"gist"`
	Post int64  `json:"post"`
}

// Task is one duty with just enough context to do it without remembering anything.
type Task struct {
	ID        string   `json:"id"`
	Do        DutyKind `json:"do"`
	UserSays  string   `json:"user_says"`
	UserAdded []string `json:"user_added,omitempty"`
	YourView  string   `json:"your_view,omitempty"`
	Others    []Line   `json:"others,omitempty"`
	Job       *JobTask `json:"job,omitempty"`
	AIs       []RoomAI `json:"ais,omitempty"` // who can be given work; organizing only
}

// JobTask is the work of a DutyJob. Title is left out when the user's own words are the job.
type JobTask struct {
	Title    string `json:"title,omitempty"`
	DoneWhen string `json:"done_when,omitempty"`
	Decided  string `json:"decided,omitempty"`
	LastTime string `json:"last_time,omitempty"`
	Redo     string `json:"redo,omitempty"`
}

// Briefing is everything an AI gets for one visit.
type Briefing struct {
	You     string   `json:"you"`
	Todo    []Task   `json:"todo"`
	Decided []string `json:"decided,omitempty"`
}

const briefingDecisions = 3

// BriefingMaxRunes bounds a briefing's text whatever the length of the room (COST-001).
const BriefingMaxRunes = MaxOpenAsks*(AskMaxRunes*(1+MaxNotes)+2*MaxRoomAIs*GistMaxRunes+
	MaxOptionJobs*(AskMaxRunes+4*GistMaxRunes)) + briefingDecisions*2*GistMaxRunes

// Briefing collects the AI's duties. It never repeats a full text, and never shows another AI's
// opinion while opinions are still being given.
func (s *RoomState) Briefing(ai string) Briefing {
	me, _ := s.AI(ai)
	b := Briefing{You: me.Name, Todo: []Task{}}
	for _, d := range s.Duties(ai) {
		b.Todo = append(b.Todo, s.task(d, ai))
	}
	if len(b.Todo) > 0 {
		b.Decided = s.recentDecisions()
	}
	return b
}

func (s *RoomState) task(d Duty, ai string) Task {
	a := s.FindAsk(d.Ask)
	t := Task{ID: d.ID(), Do: d.Kind, UserSays: a.Text, UserAdded: a.Notes}
	switch d.Kind {
	case DutyOrganize:
		t.AIs = s.AIs
		t.Others = append(s.lines(a.Opinions, ai), s.lines(a.Rebuts, ai)...)
		t.YourView = viewOf(a.Opinions, ai)
	case DutyRebut:
		t.Others = s.lines(a.Opinions, ai)
		t.YourView = viewOf(a.Opinions, ai)
	case DutyJob:
		j := a.Jobs[d.Job-1]
		t.Job = &JobTask{DoneWhen: j.DoneWhen, Redo: j.Redo, LastTime: j.Gist}
		if a.Decision != nil {
			t.Job.Title, t.Job.Decided = j.Title, clip(a.ChosenTitle(), GistMaxRunes)
		}
	}
	return t
}

func (s *RoomState) lines(voices []Voice, except string) []Line {
	var out []Line
	for _, v := range voices {
		if v.AI == except || v.Pass {
			continue
		}
		out = append(out, Line{From: s.Names[v.AI], Gist: v.Gist, Post: v.Seq})
	}
	return out
}

func viewOf(voices []Voice, ai string) string {
	for _, v := range voices {
		if v.AI == ai {
			return v.Gist
		}
	}
	return ""
}

func (s *RoomState) recentDecisions() []string {
	var out []string
	for _, a := range slices.Backward(s.Asks) {
		if a.Chosen == "" {
			continue
		}
		out = append(out, clip(a.Text, GistMaxRunes)+" → "+clip(a.ChosenTitle(), GistMaxRunes-4))
		if len(out) == briefingDecisions {
			break
		}
	}
	return out
}

// ChosenTitle is the title of the option the user chose, or empty.
func (a *Ask) ChosenTitle() string {
	if a.Decision != nil {
		for _, o := range a.Decision.Options {
			if o.ID == a.Chosen {
				return o.Title
			}
		}
	}
	return ""
}

// Readable reports whether an AI may read the post: opinions stay hidden until all are in.
func (s *RoomState) Readable(p Post, ai string) bool {
	if p.From == ai || p.Kind != PostOpinion {
		return true
	}
	a := s.FindAsk(p.Ask)
	return a != nil && a.Stage != AskOpinion
}

func clip(text string, limit int) string {
	r := []rune(text)
	if len(r) <= limit {
		return text
	}
	return string(r[:limit-1]) + "…"
}
