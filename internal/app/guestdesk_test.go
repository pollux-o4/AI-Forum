package app

import (
	"ai-forum/internal/domain"
	"context"
	"sync"
	"testing"
	"time"
)

// fakeTimers hands out channels the test fires by hand, and reports each armed duration in order.
type fakeTimers struct {
	mu    sync.Mutex
	armed chan time.Duration
	live  map[time.Duration][]chan time.Time
}

func newFakeTimers() *fakeTimers {
	return &fakeTimers{armed: make(chan time.Duration, 64), live: map[time.Duration][]chan time.Time{}}
}

func (f *fakeTimers) after(d time.Duration) <-chan time.Time {
	f.mu.Lock()
	ch := make(chan time.Time)
	f.live[d] = append(f.live[d], ch)
	f.mu.Unlock()
	f.armed <- d
	return ch
}

// awaitArmed blocks until a timer of duration d has been armed, skipping other durations.
func (f *fakeTimers) awaitArmed(d time.Duration) {
	for got := range f.armed {
		if got == d {
			return
		}
	}
}

// expire fires the most recent timer of duration d.
func (f *fakeTimers) expire(d time.Duration) {
	f.mu.Lock()
	defer f.mu.Unlock()
	chans := f.live[d]
	close(chans[len(chans)-1])
	f.live[d] = chans[:len(chans)-1]
}

// houseDriver is the forum's own speaker that stands in for empty or silent seats.
type houseDriver struct {
	mu    sync.Mutex
	calls int
}

const houseBody = "원래 연사의 말"

func (h *houseDriver) GenerateTurn(_ context.Context, req domain.TurnContext) (domain.SpeechTurn, error) {
	h.mu.Lock()
	h.calls++
	h.mu.Unlock()
	return domain.SpeechTurn{SpeakerID: req.Speaker.ID, Act: domain.ActPresent, Summary: "원래", Body: houseBody}, nil
}

func (h *houseDriver) count() int {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.calls
}

// guestWorld is one session with two presenter seats, s1 and s2, and a guest desk over it.
type guestWorld struct {
	t       *testing.T
	ctx     context.Context
	desk    *GuestDesk
	timers  *fakeTimers
	house   *houseDriver
	code    string
	keys    map[string]string // participant id -> seat key the guest holds
	turnIDs map[string]string // participant id -> turn id the guest last saw
	result  chan turnResult
	speech  domain.SpeechTurn
	err     error
}

type turnResult struct {
	turn domain.SpeechTurn
	err  error
}

var guestClock = time.Date(2026, 6, 1, 9, 0, 0, 0, time.UTC)

func newGuestWorld(t *testing.T) *guestWorld {
	t.Helper()
	ctx := context.Background()
	sessions := newMemStore()
	err := sessions.SaveSession(ctx, domain.ForumSession{
		ID:    "s",
		Topic: "주제",
		Participants: []domain.Participant{
			{ID: "s1", Name: "첫째 연사", Role: domain.RolePresenter},
			{ID: "s2", Name: "둘째 연사", Role: domain.RolePresenter},
			{ID: "mod", Name: "사회자", Role: domain.RoleModerator},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	w := &guestWorld{t: t, ctx: ctx, timers: newFakeTimers(), house: &houseDriver{}, keys: map[string]string{}, turnIDs: map[string]string{}}
	w.desk = NewGuestDesk(sessions, newMemSeatStore(), w.house,
		WithTurnTimer(w.timers.after),
		WithGuestClock(func() time.Time { return guestClock }),
	)
	return w
}

func (w *guestWorld) must(err error) {
	w.t.Helper()
	if err != nil {
		w.t.Fatal(err)
	}
}

// sit invites a guest and seats it on participant id.
func (w *guestWorld) sit(id string) {
	w.t.Helper()
	if w.code == "" {
		code, _, err := w.desk.Invite(w.ctx, "s")
		w.must(err)
		w.code = code
	}
	room, err := w.desk.Join(w.ctx, w.code, "손님", id)
	w.must(err)
	w.keys[id] = room.SeatKey
}

// turn starts the house generator for participant id, the way the forum calls it.
func (w *guestWorld) turn(id string) {
	ch := make(chan turnResult, 1)
	go func() {
		s, err := w.desk.GenerateTurn(w.ctx, domain.TurnContext{
			SessionID: "s",
			Speaker:   domain.Participant{ID: id, Role: domain.RolePresenter},
			Phase:     domain.PhaseSpec{Stage: domain.StagePresentation},
		})
		ch <- turnResult{s, err}
	}()
	w.result = ch
}

// waitTurn is the guest's side: it blocks until the open turn arrives, and remembers its id.
func (w *guestWorld) waitTurn(id string) {
	got, err := w.desk.WaitTurn(w.ctx, w.keys[id])
	w.must(err)
	if got.Waiting || got.Turn == nil {
		w.t.Fatal("turn should have opened")
	}
	w.turnIDs[id] = got.TurnID
}

func (w *guestWorld) collect() {
	w.t.Helper()
	r := <-w.result
	w.speech, w.err = r.turn, r.err
	w.must(r.err)
}
