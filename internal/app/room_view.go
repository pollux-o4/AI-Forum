package app

import (
	"ai-forum/internal/domain"
	"maps"
	"time"
)

// roomViewAsks keeps a long room's screen update small.
//
// shortcut: 오래된 일은 화면에서 빠지고 기록에만 남음, 방 하나에 일이 50개를 넘기 시작하면 이전 기록 보기 추가.
const roomViewAsks = 50

// AIState is what the owner needs to know about an AI at a glance.
type AIState string

const (
	AINew     AIState = "new"     // never connected
	AIResting AIState = "resting" // nothing to do
	AICalled  AIState = "called"  // has work it has not picked up
	AIWorking AIState = "working" // picked its work up
)

// AIView is one AI on the owner's screen.
type AIView struct {
	domain.RoomAI
	State AIState `json:"state"`
	// Companion names the owner's own AI behind it, the same in every room.
	Companion string     `json:"companion,omitempty"`
	SeenAt    *time.Time `json:"seen_at,omitempty"`
	// Every is how many seconds usually pass between its visits.
	Every int `json:"every,omitempty"`
	// Since is when the server started the answer it is waiting for.
	Since *time.Time `json:"since,omitempty"`
	// Problem is why an AI of this PC could not answer now, and what to do about it.
	Problem string `json:"problem,omitempty"`
}

// RoomView is the owner's screen. It is derived from the log. An update carries only the asks that
// changed after Since; a screen that knows less than that asks for the whole again.
type RoomView struct {
	Room domain.Room `json:"room"`
	Seq  int64       `json:"seq"`
	// Since is the post this update builds on. A whole view has none.
	Since int64         `json:"since,omitempty"`
	AIs   []AIView      `json:"ais"`
	Asks  []*domain.Ask `json:"asks"`
	// Names has every AI by id, also those that left.
	Names map[string]string `json:"names"`
	// Waits says for which AIs each open ask waits, by ask number.
	Waits map[int64][]string `json:"waits"`
	// Due says when each open ask goes on without them.
	Due map[int64]time.Time `json:"due"`
}

// AISeat is a new place. Key is shown once, and only for an AI connected just now.
type AISeat struct {
	AI   domain.RoomAI `json:"ai"`
	Key  string        `json:"key,omitempty"`
	Room RoomView      `json:"room"`
}

// viewOf returns what changed after since, or everything when it is 0.
func (r *Rooms) viewOf(l *liveRoom, since int64) RoomView {
	v := RoomView{
		Room: l.room, Seq: l.state.Seq, Since: since, AIs: []AIView{}, Asks: []*domain.Ask{},
		Names: maps.Clone(l.state.Names), Waits: map[int64][]string{}, Due: map[int64]time.Time{},
	}
	for _, ai := range l.state.AIs {
		v.AIs = append(v.AIs, r.aiView(l, ai))
	}
	for _, a := range l.state.Asks[max(0, len(l.state.Asks)-roomViewAsks):] {
		if a.Moved <= since {
			continue
		}
		c := a.Clone()
		c.Yours = c.NeedsOwner()
		v.Asks = append(v.Asks, c)
	}
	for _, a := range l.state.Open() {
		if missing := a.Missing(); len(missing) > 0 {
			v.Waits[a.Seq] = missing
		}
		if due, ok := l.due(a); ok {
			v.Due[a.Seq] = due
		}
	}
	return v
}

func (r *Rooms) aiView(l *liveRoom, ai domain.RoomAI) AIView {
	view := AIView{RoomAI: ai, State: AINew}
	if r.playerOf(ai) != nil {
		view.State = AIResting
		if run := l.runs[ai.ID]; run != nil {
			view.State, view.Since = AIWorking, &run.since
		}
		if r.mates != nil {
			view.Problem = r.mates.Problem(ai.App)
		}
		return view
	}
	seat := l.seats[ai.ID]
	if seat == nil {
		return view
	}
	view.Companion = seat.CompanionID
	if seat.SeenAt.IsZero() {
		return view
	}
	seen := seat.SeenAt
	view.SeenAt, view.Every, view.State = &seen, seat.Every, AIResting
	for _, d := range l.state.Duties(ai.ID) {
		if d.Since > seat.ReadSeq {
			view.State = AICalled
			break
		}
		view.State = AIWorking
	}
	return view
}
