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
	State  AIState    `json:"state"`
	SeenAt *time.Time `json:"seen_at,omitempty"`
}

// RoomView is the owner's screen. It is derived from the log and sent whole at every change.
type RoomView struct {
	Room domain.Room   `json:"room"`
	Seq  int64         `json:"seq"`
	AIs  []AIView      `json:"ais"`
	Asks []*domain.Ask `json:"asks"`
	// Names has every AI by id, also those that left.
	Names map[string]string `json:"names"`
	// Waits says for which AIs each open ask waits, by ask number.
	Waits map[int64][]string `json:"waits"`
}

// AISeat is a new place with the key that is shown once.
type AISeat struct {
	AI   domain.RoomAI `json:"ai"`
	Key  string        `json:"key"`
	Room RoomView      `json:"room"`
}

func (l *liveRoom) view() RoomView {
	v := RoomView{
		Room: l.room, Seq: l.state.Seq, AIs: []AIView{}, Asks: []*domain.Ask{},
		Names: maps.Clone(l.state.Names), Waits: map[int64][]string{},
	}
	for _, ai := range l.state.AIs {
		v.AIs = append(v.AIs, l.aiView(ai))
	}
	for _, a := range l.state.Asks[max(0, len(l.state.Asks)-roomViewAsks):] {
		c := a.Clone()
		c.Yours = c.NeedsOwner()
		v.Asks = append(v.Asks, c)
	}
	for _, a := range l.state.Open() {
		if missing := a.Missing(); len(missing) > 0 {
			v.Waits[a.Seq] = missing
		}
	}
	return v
}

func (l *liveRoom) aiView(ai domain.RoomAI) AIView {
	view := AIView{RoomAI: ai, State: AINew}
	seat := l.seats[ai.ID]
	if seat == nil || seat.SeenAt.IsZero() {
		if ai.App == ExampleApp {
			view.State = AIResting
		}
		return view
	}
	seen := seat.SeenAt
	view.SeenAt, view.State = &seen, AIResting
	for _, d := range l.state.Duties(ai.ID) {
		if d.Since > seat.ReadSeq {
			view.State = AICalled
			break
		}
		view.State = AIWorking
	}
	return view
}
