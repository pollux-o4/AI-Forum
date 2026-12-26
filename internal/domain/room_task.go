package domain

import (
	"strconv"
)

// What one duty needs to be done, told in as few words as possible (FORUM-007, COST-001).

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
	AIs       []RoomAI  `json:"ais,omitempty"`         // who can be given work; organizing and leading only
	Away      []string  `json:"away,omitempty"`        // ids of those that are not here now; leading only
	Called    string    `json:"called,omitempty"`      // id of the one the user named; leading only
}

// JobTask is the work of a DutyJob. Title is left out when the user's own words are the job.
type JobTask struct {
	Title    string `json:"title,omitempty"`
	DoneWhen string `json:"done_when,omitempty"`
	Decided  string `json:"decided,omitempty"`
	LastTime string `json:"last_time,omitempty"`
	Redo     string `json:"redo,omitempty"`
	// With says who does what beside this, so that nobody does it twice and a later part can build on an
	// earlier one.
	With []Beside `json:"with,omitempty"`
	// Combine asks for one result out of the parts in With.
	Combine bool `json:"combine,omitempty"`
}

// Beside is another part of the same work. Result and Post are there once it is done.
type Beside struct {
	From   string `json:"from"`
	Title  string `json:"title"`
	Result string `json:"result,omitempty"`
	Post   int64  `json:"post,omitempty"`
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
			t.Job = s.jobTask(a, d.Job-1)
		}
		return t
	}
	if d.Kind == DutyOrganize {
		t.AIs = s.AIs
	}
	if d.Kind == DutyLead {
		t.AIs, t.Away, t.Called = s.AIs, a.away, a.Named
		return t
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

func (s *RoomState) jobTask(a *Ask, at int) *JobTask {
	j := a.Jobs[at]
	job := &JobTask{DoneWhen: j.DoneWhen, Redo: j.Redo, LastTime: j.Gist, Combine: j.Combines}
	if a.Says != nil && a.Decision == nil {
		job.Title = j.Title
		for i, other := range a.Jobs {
			if i != at {
				part := Beside{From: s.Names[other.To], Title: other.Title}
				if other.Status == JobDone {
					part.Result, part.Post = other.Gist, other.Report
				}
				job.With = append(job.With, part)
			}
		}
	}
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
