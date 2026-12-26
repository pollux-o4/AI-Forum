package domain

import (
	"encoding/json"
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
	DutyReply    DutyKind = "reply"
	DutyOrganize DutyKind = "organize"
	DutyJob      DutyKind = "job"
	DutyReview   DutyKind = "review" // a look at the finished brief, by an AI that came later
)

// Duty is the only reason to wake an AI (FORUM-007). Duties are derived from the state, never stored.
type Duty struct {
	Kind  DutyKind
	Ask   int64
	Job   int   // 1-based; DutyJob only
	Point int64 // the rebuttal in dispute; DutyReply only
	Round int   // times handed back, or moves made so far
	Since int64 // the post that made it due
}

// ID names the duty. Work handed back and a dispute answered get a new id, so a late retry cannot
// answer the new round.
func (d Duty) ID() string {
	switch d.Kind {
	case DutyJob:
		return fmt.Sprintf("%d.job.%d.%d", d.Ask, d.Job, d.Round)
	case DutyReply:
		return fmt.Sprintf("%d.reply.%d.%d", d.Ask, d.Point, d.Round)
	default:
		return fmt.Sprintf("%d.%s", d.Ask, d.Kind)
	}
}

// ParseDutyID reads an id made by Duty.ID.
func ParseDutyID(id string) (Duty, bool) {
	parts := strings.Split(id, ".")
	ask, err := strconv.ParseInt(parts[0], 10, 64)
	if err != nil || len(parts) < 2 {
		return Duty{}, false
	}
	d := Duty{Kind: DutyKind(parts[1]), Ask: ask}
	if len(parts) == 2 {
		return d, d.Kind == DutyOpinion || d.Kind == DutyRebut || d.Kind == DutyOrganize || d.Kind == DutyReview
	}
	if len(parts) != 4 {
		return Duty{}, false
	}
	which, err := strconv.ParseInt(parts[2], 10, 32)
	round, roundErr := strconv.Atoi(parts[3])
	if err != nil || roundErr != nil {
		return Duty{}, false
	}
	d.Round = round
	switch d.Kind {
	case DutyJob:
		d.Job = int(which)
	case DutyReply:
		d.Point = which
	default:
		return Duty{}, false
	}
	return d, true
}

var stageDuty = map[AskStage]DutyKind{AskOpinion: DutyOpinion, AskRebut: DutyRebut, AskBrief: DutyOrganize}

// Duties lists what the AI owes now, oldest ask first.
func (s *RoomState) Duties(ai string) []Duty {
	var out []Duty
	for _, a := range s.open {
		if a.Stage == AskReply && slices.Contains(a.Crew, ai) {
			for _, p := range a.Points.OwedBy(ai) {
				id, _ := strconv.ParseInt(p.ID, 10, 64) // pointID made it
				out = append(out, Duty{Kind: DutyReply, Ask: a.Seq, Point: id, Round: p.Moves, Since: max(p.Seq, a.argued)})
			}
		} else if a.owes(ai) {
			out = append(out, Duty{Kind: stageDuty[a.Stage], Ask: a.Seq, Since: a.Since})
		} else if slices.Contains(a.Later, ai) {
			d := Duty{Kind: DutyOpinion, Ask: a.Seq, Since: max(a.Seq, a.noted)}
			if a.Decision != nil {
				d.Kind, d.Since = DutyReview, max(a.briefed, a.noted)
			}
			out = append(out, d)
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
	From     string   `json:"from"`
	Gist     string   `json:"gist"`
	Evidence []string `json:"evidence,omitempty"`
	Post     int64    `json:"post"`
}

// Dispute is a point between two AIs, by name.
type Dispute struct {
	Post   int64       `json:"post"`
	From   string      `json:"from"`
	To     string      `json:"to"`
	Says   string      `json:"says"`
	Last   string      `json:"last,omitempty"`
	LastBy string      `json:"last_by,omitempty"`
	Status PointStatus `json:"status"`
}

// Task is one duty with just enough context to do it. What the AI already has is left out.
type Task struct {
	ID        string    `json:"id"`
	Do        DutyKind  `json:"do"`
	UserSays  string    `json:"user_says,omitempty"`
	UserAdded []string  `json:"user_added,omitempty"`
	YourView  string    `json:"your_view,omitempty"`
	Others    []Line    `json:"others,omitempty"`
	About     *Dispute  `json:"about,omitempty"`    // what to answer; replying only
	Disputes  []Dispute `json:"disputes,omitempty"` // the other ones
	Job       *JobTask  `json:"job,omitempty"`
	Brief     string    `json:"recommended,omitempty"` // what the others came to; reviewing only
	AIs       []RoomAI  `json:"ais,omitempty"`         // who can be given work; organizing only
}

// JobTask is the work of a DutyJob. Title is left out when the user's own words are the job.
type JobTask struct {
	Title    string `json:"title,omitempty"`
	DoneWhen string `json:"done_when,omitempty"`
	Decided  string `json:"decided,omitempty"`
	LastTime string `json:"last_time,omitempty"`
	Redo     string `json:"redo,omitempty"`
}

// Seen is how far an AI has read, per ask. The AI keeps it and sends it back; the server never guesses,
// because a scheduled run forgets what an earlier run was told (ADR-0026). It is kept per ask because a
// briefing only tells about the asks that have work.
type Seen map[int64]int64

// UnmarshalJSON reads what an AI sends back, also when its app wrapped it in a string. Anything
// unreadable counts as nothing seen: the AI then gets everything again instead of an error.
func (s *Seen) UnmarshalJSON(raw []byte) error {
	var wrapped string
	if json.Unmarshal(raw, &wrapped) == nil {
		raw = []byte(wrapped)
	}
	var seen map[int64]int64
	if json.Unmarshal(raw, &seen) == nil {
		*s = seen
	}
	return nil
}

// NextStep tells an AI what to do after this answer.
type NextStep string

const (
	NextWork NextStep = "work" // there is something in todo
	NextWait NextStep = "wait" // stay: the discussion is going on
	NextDone NextStep = "done" // leave: the bell calls when there is work
)

// Briefing is everything an AI gets for one visit.
type Briefing struct {
	You     string   `json:"you,omitempty"`
	Todo    []Task   `json:"todo"`
	Decided []string `json:"decided,omitempty"`
	Seen    Seen     `json:"seen,omitempty"`
	Next    NextStep `json:"next"`
}

const briefingDecisions = 3

// BriefingMaxRunes bounds a briefing's text whatever the length of the room (COST-001).
const BriefingMaxRunes = MaxOpenAsks*(AskMaxRunes*(1+MaxNotes)+
	(2+maxVoiceEvidence)*MaxRoomAIs*GistMaxRunes+ // what the others said
	GistMaxRunes+ // what they recommend
	2*4*MaxRoomAIs*GistMaxRunes+ // disputes: names, both sides, and once more as the one to answer
	MaxOptionJobs*(AskMaxRunes+4*GistMaxRunes)) + briefingDecisions*2*GistMaxRunes

// Briefing collects the AI's duties and what happened in those asks since it last looked. It never
// repeats a full text, and never shows a round's answers while that round is still open.
func (s *RoomState) Briefing(ai string, seen Seen, now time.Time) Briefing {
	me, _ := s.AI(ai)
	b := Briefing{Todo: []Task{}, Seen: Seen{}}
	var latest int64
	for ask, seq := range seen {
		if a := s.FindAsk(ask); a != nil && a.Stage != AskClosed && seq >= ask && seq <= s.Seq {
			b.Seen[ask] = seq
			latest = max(latest, seq)
		}
	}
	if latest == 0 {
		b.You = me.Name
	}
	for _, d := range s.Duties(ai) {
		b.Todo = append(b.Todo, s.task(d, ai, b.Seen[d.Ask]))
		b.Seen[d.Ask] = s.Seq // a second duty of the same ask does not repeat the first one
		if d.Kind == DutyOpinion {
			b.Seen[d.Ask] = d.Since // what the others said is still kept from it, so it has not seen that
		}
	}
	if b.Next = s.NextFor(ai, now); b.Next == NextWork {
		b.Decided = s.decisionsSince(latest)
	}
	return b
}

// NextFor tells what the AI should do about this room now.
func (s *RoomState) NextFor(ai string, now time.Time) NextStep {
	switch {
	case len(s.Duties(ai)) > 0:
		return NextWork
	case s.stays(ai, now):
		return NextWait
	}
	return NextDone
}

// stays reports whether an AI without work should wait: its discussion goes on, and not long ago
// something happened. Choosing counts, because the work often starts right after it.
func (s *RoomState) stays(ai string, now time.Time) bool {
	return now.Sub(s.At) < StayFor && slices.ContainsFunc(s.open, func(a *Ask) bool {
		return a.Stage != AskWork && slices.Contains(a.Crew, ai)
	})
}

func (s *RoomState) task(d Duty, ai string, since int64) Task {
	a := s.FindAsk(d.Ask)
	t := Task{ID: d.ID(), Do: d.Kind}
	if since == 0 {
		t.UserSays = a.Text
	}
	if a.noted > since {
		t.UserAdded = a.Notes
	}
	if d.Kind == DutyJob {
		if d.Since > since {
			t.Job = s.jobTask(a, a.Jobs[d.Job-1])
		}
		return t
	}
	if d.Kind == DutyOrganize {
		t.AIs = s.AIs
	}
	if d.Kind == DutyOpinion {
		return t
	}
	if since == 0 {
		t.YourView = viewOf(a.Opinions, ai)
	}
	if d.Kind == DutyReview && a.briefed > since {
		t.Brief = clip(a.titleOf(a.Decision.RecommendedID), GistMaxRunes)
	}
	t.Others = append(s.lines(a.Opinions, ai, a.heard, since), s.lines(a.Rebuts, ai, a.argued, since)...)
	for _, p := range a.Points {
		dispute := s.dispute(p)
		switch {
		case d.Kind == DutyReply && dispute.Post == d.Point:
			t.About = &dispute
		case news(p.Seq, a.argued, since):
			t.Disputes = append(t.Disputes, dispute)
		}
	}
	return t
}

func (s *RoomState) jobTask(a *Ask, j Job) *JobTask {
	job := &JobTask{DoneWhen: j.DoneWhen, Redo: j.Redo, LastTime: j.Gist}
	if a.Decision != nil {
		job.Title, job.Decided = j.Title, clip(a.ChosenTitle(), GistMaxRunes)
	}
	return job
}

func (s *RoomState) dispute(p Point) Dispute {
	id, _ := strconv.ParseInt(p.ID, 10, 64) // pointID made it
	return Dispute{
		Post: id, From: s.Names[p.RaisedBy], To: s.Names[p.Against], Says: p.Title,
		Last: p.Stand, LastBy: s.Names[p.StandBy], Status: p.Status,
	}
}

// news reports whether something said at seq and made known at told is new to an AI that read up to since.
func news(seq, told, since int64) bool { return told != 0 && max(seq, told) > since }

// lines leaves out rebuttals that became a dispute: those are told as one.
func (s *RoomState) lines(voices []Voice, except string, told, since int64) []Line {
	var out []Line
	for _, v := range voices {
		if v.AI == except || v.Pass || v.On != 0 || !news(v.Seq, told, since) {
			continue
		}
		out = append(out, Line{From: s.Names[v.AI], Gist: v.Gist, Evidence: v.Evidence, Post: v.Seq})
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

func (s *RoomState) decisionsSince(seq int64) []string {
	var out []string
	for _, a := range slices.Backward(s.Asks) {
		if a.picked <= seq {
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
func (a *Ask) ChosenTitle() string { return a.titleOf(a.Chosen) }

func (a *Ask) titleOf(option string) string {
	if a.Decision != nil {
		for _, o := range a.Decision.Options {
			if o.ID == option {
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
