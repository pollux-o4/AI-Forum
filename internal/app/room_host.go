package app

import (
	"context"
	"slices"
	"strings"

	"ai-forum/internal/domain"
)

// Somebody always answers at once (FORUM-017): on the owner's PC, whatever is said goes to an AI the
// server can start, which decides how much help it needs.

// Earlier is one thing the user said before, and what came of it. It makes "make it shorter" mean something.
type Earlier struct {
	User   string        `json:"user"`
	By     string        `json:"by,omitempty"`
	Answer string        `json:"answer,omitempty"`
	Body   string        `json:"body,omitempty"`
	Files  []domain.File `json:"files,omitempty"`

	report int64
}

const (
	earlierAsks  = 5
	earlierBytes = 24 << 10 // of files; a longer one is named, not quoted
	partsBytes   = 96 << 10
)

// hosted has an ask taken by an AI that is here. It brings one in when nobody is.
// Someone the user named who is here answers directly.
func (r *Rooms) hosted(ctx context.Context, l *liveRoom, p domain.Post) (domain.Post, error) {
	p = r.asked(l, p)
	p.Leads, p.Jobs = nil, nil
	if r.mates == nil || p.Kind != domain.PostAsk || p.To != "" && r.isHere(l, p.To) ||
		slices.ContainsFunc(l.state.AIs, func(ai domain.RoomAI) bool { return ai.App == ExampleApp }) {
		return p, nil
	}
	p.Leads = r.leads(l)
	if len(p.Leads) == 0 && len(l.state.AIs) < domain.MaxRoomAIs {
		if mate, ok := r.mates.Host(l.state.AIs); ok {
			if err := r.seat(ctx, l, &mate, domain.Companion{}); err != nil {
				return p, err
			}
			p.Leads = []string{mate.ID}
		}
	}
	if len(p.Leads) > 0 {
		p.Later = r.absent(l)
	}
	return p, nil
}

// leads lists the AIs of this PC that can answer, those that do nothing right now first.
func (r *Rooms) leads(l *liveRoom) []string {
	var free, busy []string
	for _, ai := range l.state.AIs {
		switch {
		case !r.mates.Plays(ai.App) || r.mates.Problem(ai.App) != "":
		case l.runs[ai.ID] == nil:
			free = append(free, ai.ID)
		default:
			busy = append(busy, ai.ID)
		}
	}
	return append(free, busy...)
}

func (r *Rooms) isHere(l *liveRoom, id string) bool {
	ai, ok := l.state.AI(id)
	return ok && (r.playerOf(ai) != nil || r.onTheLine(l.seats[id]))
}

func (r *Rooms) absent(l *liveRoom) []string {
	var out []string
	for _, ai := range l.state.AIs {
		if !r.isHere(l, ai.ID) {
			out = append(out, ai.ID)
		}
	}
	return out
}

// earlier lists the last things that were said before this ask, oldest first.
func (l *liveRoom) earlier(ask int64) []Earlier {
	var out []Earlier
	for _, a := range slices.Backward(l.state.Asks) {
		if a.Seq >= ask {
			continue
		}
		e := Earlier{User: clip(a.Text, 300)}
		for _, j := range a.Jobs {
			if j.Report != 0 { // also a question back to the user, which the next words may answer
				e.By, e.Answer, e.report = l.state.Names[j.To], j.Gist, j.Report
			}
		}
		if e.report == 0 && a.Decision != nil {
			e.Answer = choices(a)
		}
		if out = append(out, e); len(out) == earlierAsks {
			break
		}
	}
	slices.Reverse(out)
	return out
}

// choices names what a discussion came to, so that "the second one, please" can be understood.
func choices(a *domain.Ask) string {
	if chosen := a.ChosenTitle(); chosen != "" {
		return "고른 안: " + chosen
	}
	var titles []string
	for _, o := range a.Decision.Options {
		titles = append(titles, o.Title)
	}
	return "사용자가 고르는 중인 안: " + strings.Join(titles, ", ")
}

// withLastInFull adds the text of the newest answer: what the user says next is mostly about that.
func (r *Rooms) withLastInFull(ctx context.Context, roomID string, before []Earlier) []Earlier {
	for i := range slices.Backward(before) {
		if e := &before[i]; e.report != 0 {
			if post, err := r.store.PostAt(ctx, roomID, e.report); err == nil {
				e.Body, e.Files = post.Body, within(post.Files, earlierBytes)
			}
			break
		}
	}
	return before
}

// within keeps the files that fit together.
func within(files []domain.File, limit int) []domain.File {
	var out []domain.File
	for _, f := range files {
		if limit -= len(f.Content); limit < 0 {
			break
		}
		out = append(out, f)
	}
	return out
}

// parts are the finished jobs that a combining job puts together.
func (l *liveRoom) parts(d domain.Duty) []Said {
	a := l.state.FindAsk(d.Ask)
	if d.Kind != domain.DutyJob || !a.Jobs[d.Job-1].Combines {
		return nil
	}
	var out []Said
	for _, j := range a.Jobs {
		if j.Status == domain.JobDone && !j.Combines {
			out = append(out, Said{From: l.state.Names[j.To], Post: j.Report})
		}
	}
	return out
}
