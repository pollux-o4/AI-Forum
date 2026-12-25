package domain

import (
	"cmp"
	"slices"
	"strings"
)

// Limits on a point in dispute (DATA-005). They bound what is passed on and how long two sides go on.
const (
	MaxPointEvidence = 3
	MaxMoves         = 3
)

// PointStatus is how far a point has come.
type PointStatus string

// A point starts open, becomes contested when someone disagrees, and settled when someone gives way.
const (
	PointOpen      PointStatus = "open"
	PointContested PointStatus = "contested"
	PointSettled   PointStatus = "settled"
)

// Point is one thing a discussion has to settle.
type Point struct {
	ID       string      `json:"id"`
	Title    string      `json:"title"`
	Why      string      `json:"why,omitempty"`
	RaisedBy string      `json:"raised_by,omitempty"`
	Against  string      `json:"against,omitempty"` // who has to answer; empty means anyone may
	Status   PointStatus `json:"status"`
	Stand    string      `json:"stand,omitempty"` // the latest word on it
	StandBy  string      `json:"stand_by,omitempty"`
	Evidence []string    `json:"evidence,omitempty"`
	Moves    int         `json:"moves,omitempty"`
	Seq      int64       `json:"seq"` // the log entry that changed it last
}

// Move is what one log entry does to one point.
type Move struct {
	Seq      int64
	Point    string
	By       string
	Act      SpeechAct
	Text     string
	Evidence []string
}

// Board is what a discussion has worked out so far (DATA-005). It is never stored: a forum turns its
// speeches into moves, a room its posts, and the board is the fold of them. Points keep the order in
// which they were raised. A board handed out is never changed; Raise and Apply replace what they touch.
type Board []Point

// moveOutcome lists the acts that change a status. Any other act only adds a word or evidence.
var moveOutcome = map[SpeechAct]PointStatus{
	ActRebuttal:   PointContested,
	ActQuestion:   PointContested,
	ActConcession: PointSettled,
	ActSynthesis:  PointSettled,
}

func (b Board) find(id string) int {
	return slices.IndexFunc(b, func(p Point) bool { return p.ID == id })
}

// Point returns the point with this id.
func (b Board) Point(id string) (Point, bool) {
	if i := b.find(id); i >= 0 {
		return b[i], true
	}
	return Point{}, false
}

// Raise adds a point once.
func (b Board) Raise(p Point) Board {
	if b.find(p.ID) >= 0 {
		return b
	}
	p.Status = cmp.Or(p.Status, PointOpen)
	return append(b[:len(b):len(b)], p)
}

// Apply is the only rule for what a move does. A move on an unknown point changes nothing.
func (b Board) Apply(m Move) Board {
	i := b.find(m.Point)
	if i < 0 {
		return b
	}
	p := b[i]
	p.Status = cmp.Or(moveOutcome[m.Act], p.Status)
	p.Seq, p.Moves = m.Seq, p.Moves+1
	if m.Text != "" { // giving way without a word leaves the other side's
		p.Stand, p.StandBy = m.Text, m.By
	}
	if len(m.Evidence) > 0 {
		all := slices.Concat(p.Evidence, m.Evidence)
		p.Evidence = all[max(0, len(all)-MaxPointEvidence):]
	}
	next := slices.Clone(b)
	next[i] = p
	return next
}

// Since returns the points changed after a log entry. Merging it into the board of that time by the
// larger Seq gives this board.
func (b Board) Since(seq int64) Board {
	return slices.DeleteFunc(slices.Clone(b), func(p Point) bool { return p.Seq <= seq })
}

// live reports whether the point can still move: not settled, and neither side out of words.
func (p Point) live() bool { return p.Status != PointSettled && p.Moves < MaxMoves }

// LastBy is who spoke last on the point, or who raised it.
func (p Point) LastBy() string { return cmp.Or(p.StandBy, p.RaisedBy) }

// Live reports whether anything is left to talk about.
func (b Board) Live() bool { return slices.ContainsFunc(b, Point.live) }

// OwedBy lists the points where the named party has to answer the other one next.
func (b Board) OwedBy(who string) []Point {
	var out []Point
	for _, p := range b {
		if p.Against != "" && p.live() && p.LastBy() != who && (p.Against == who || p.RaisedBy == who) {
			out = append(out, p)
		}
	}
	return out
}

// pressing points come before untouched ones: the dispute under way, or what the user brought up.
func (p Point) pressing() bool { return p.Moves > 0 || p.RaisedBy == FromUser }

// FocusFor picks what a speaker takes up next: the newest pressing point, then the oldest one nobody
// has touched. Nobody answers their own last word. It returns nil when nothing is left for them; with an
// empty name it tells what the whole table should take up.
func (b Board) FocusFor(who string) *Point {
	var best *Point
	for i, p := range b {
		if !p.live() || p.LastBy() == who {
			continue
		}
		if best == nil || (p.pressing() && (!best.pressing() || p.Seq > best.Seq)) {
			best = &b[i]
		}
	}
	return best
}

// Digest is the board as far as one model call may read it: unsettled points first, newest last.
func (b Board) Digest(limit int) Board {
	if len(b) <= limit {
		return b
	}
	ranked := slices.Clone(b)
	slices.SortStableFunc(ranked, func(x, y Point) int {
		return cmp.Or(cmp.Compare(statusRank[x.Status], statusRank[y.Status]), cmp.Compare(y.Seq, x.Seq))
	})
	return ranked[:limit]
}

var statusRank = map[PointStatus]int{PointContested: 0, PointOpen: 1, PointSettled: 2}

// Carried is what a follow-up forum inherits from the one before it (FORUM-012).
type Carried struct {
	SessionID string `json:"session_id"`
	Topic     string `json:"topic"`
	Chosen    string `json:"chosen,omitempty"`  // the recommendation of that forum
	Outcome   string `json:"outcome,omitempty"` // how it went, in the user's words
	Points    Board  `json:"points"`
}

// ForumBoard folds a forum's speeches. Two issues with the same title are one point.
func ForumBoard(frame *DiscussionFrame, events []StageEvent) Board {
	var b Board
	if frame != nil && frame.Carried != nil {
		b = slices.Clip(frame.Carried.Points)
	}
	alias := map[string]string{}
	byTitle := make(map[string]string, len(b))
	for _, p := range b {
		byTitle[titleKey(p.Title)] = p.ID
	}
	for _, ev := range events {
		for _, iss := range ev.Raised {
			key := titleKey(iss.Title)
			if known, ok := byTitle[key]; ok {
				alias[iss.ID] = known
				continue
			}
			byTitle[key] = iss.ID
			b = b.Raise(Point{ID: iss.ID, Title: iss.Title, Why: iss.Description, RaisedBy: iss.RaisedBy, Seq: ev.Seq})
		}
		raisedHere := slices.ContainsFunc(ev.Raised, func(iss Issue) bool { return iss.ID == ev.IssueID })
		if raisedHere || ev.IssueID == "" || ev.SpeechAct == ActPresent || ev.SpeechAct == ActFrame {
			continue
		}
		evidence := make([]string, len(ev.Evidence))
		for i, e := range ev.Evidence {
			evidence[i] = e.Summary
		}
		b = b.Apply(Move{
			Seq: ev.Seq, Point: cmp.Or(alias[ev.IssueID], ev.IssueID), By: ev.SpeakerID,
			Act: ev.SpeechAct, Text: ev.Summary, Evidence: evidence,
		})
	}
	return b
}

func titleKey(title string) string { return strings.ToLower(strings.Join(strings.Fields(title), "")) }

// Carry prepares the board for the next forum: what was contested may be argued afresh.
func (b Board) Carry() Board {
	next := slices.Clone(b)
	for i := range next {
		next[i].Seq, next[i].Against = 0, ""
		if next[i].Status != PointSettled {
			next[i].Moves = 0
		}
	}
	return next.Digest(maxCarriedPoints)
}

// maxCarriedPoints keeps a long chain of follow-ups readable for its speakers.
const maxCarriedPoints = 12

// HeldBy returns the unsettled point on which this party had the last word most recently.
func (b Board) HeldBy(who string) *Point {
	var held *Point
	for i, p := range b {
		if p.Status != PointSettled && p.LastBy() == who && (held == nil || p.Seq >= held.Seq) {
			held = &b[i]
		}
	}
	return held
}
