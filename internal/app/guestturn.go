package app

import (
	"ai-forum/internal/domain"
	"context"
	"errors"
	"fmt"
	"time"
)

type slot struct{ sessionID, participantID string }

// slotState only holds entries while something is pending, so no map entry outlives its turn.
type slotState struct {
	turn   *openTurn
	wake   chan struct{} // closed when a turn opens, to release blocked WaitTurn calls
	asleep int           // WaitTurn calls blocked on wake; the last to give up removes it
	absent bool          // the guest timed out and has not called WaitTurn since
}

type openTurn struct {
	id    string
	stage domain.Stage
	view  domain.TurnContext
	reply chan domain.SpeechTurn // buffered; Speak sends at most once
	left  chan struct{}          // closed when the guest leaves mid-turn
}

// GenerateTurn implements domain.AgentDriver.
func (d *GuestDesk) GenerateTurn(ctx context.Context, req domain.TurnContext) (domain.SpeechTurn, error) {
	seat, found, err := d.seatOf(ctx, req.SessionID, req.Speaker.ID)
	if err != nil {
		return domain.SpeechTurn{}, err
	}
	if !found {
		return d.standIn.GenerateTurn(ctx, req)
	}
	sl := slot{seat.SessionID, seat.ParticipantID}
	turn, wait := d.openTurn(sl, req)
	timer := d.after(wait)
	select {
	case speech := <-turn.reply:
		return speech, nil
	case <-timer:
		if speech, ok := d.closeTurn(sl, turn, true); ok {
			return speech, nil
		}
	case <-turn.left:
		if speech, ok := d.closeTurn(sl, turn, false); ok {
			return speech, nil
		}
	case <-ctx.Done():
		d.closeTurn(sl, turn, false)
		return domain.SpeechTurn{}, ctx.Err()
	}
	return d.standIn.GenerateTurn(ctx, req)
}

// WaitTurn returns at once when the seat's turn is open, otherwise waits up to guestPollWait.
func (d *GuestDesk) WaitTurn(ctx context.Context, seatKey string) (GuestTurn, error) {
	sl, err := d.slotOf(ctx, seatKey)
	if err != nil {
		return GuestTurn{}, err
	}
	d.mu.Lock()
	st := d.stateLocked(sl)
	st.absent = false
	if t := st.turn; t != nil {
		d.mu.Unlock()
		return guestTurnOf(t), nil
	}
	if st.wake == nil {
		st.wake, st.asleep = make(chan struct{}), 0
	}
	st.asleep++
	wake := st.wake
	d.mu.Unlock()

	timer := d.after(guestPollWait)
	select {
	case <-wake:
		d.mu.Lock()
		defer d.mu.Unlock()
		if t := st.turn; t != nil {
			return guestTurnOf(t), nil
		}
		return GuestTurn{Waiting: true}, nil
	case <-timer:
		d.releaseWaiter(sl, st, wake)
		return GuestTurn{Waiting: true}, nil
	case <-ctx.Done():
		d.releaseWaiter(sl, st, wake)
		return GuestTurn{}, ctx.Err()
	}
}

// Speak answers the open turn of the seat. A turn that already closed is ErrTurnClosed.
func (d *GuestDesk) Speak(ctx context.Context, seatKey string, s GuestSpeech) error {
	sl, err := d.slotOf(ctx, seatKey)
	if err != nil {
		return err
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	st := d.slots[sl]
	if st == nil || st.turn == nil || s.TurnID == "" || st.turn.id != s.TurnID {
		return ErrTurnClosed
	}
	t := st.turn
	speech, err := buildSpeech(s, t.stage, sl.participantID)
	if err != nil {
		return err
	}
	t.reply <- speech
	st.turn = nil
	d.dropIfIdle(sl)
	return nil
}

// seatOf finds the guest seat of a participant, if a guest holds it.
func (d *GuestDesk) seatOf(ctx context.Context, sessionID, participantID string) (domain.Seat, bool, error) {
	seats, err := d.seats.ListSeats(ctx, sessionID)
	if err != nil {
		return domain.Seat{}, false, err
	}
	for _, s := range seats {
		if s.ParticipantID == participantID {
			return s, true, nil
		}
	}
	return domain.Seat{}, false, nil
}

func (d *GuestDesk) slotOf(ctx context.Context, seatKey string) (slot, error) {
	seat, err := d.seats.SeatByKey(ctx, hashKey(seatKey))
	if errors.Is(err, domain.ErrNotFound) {
		return slot{}, fmt.Errorf("자리 키가 올바르지 않아요. %w", domain.ErrNotFound)
	}
	if err != nil {
		return slot{}, err
	}
	return slot{seat.SessionID, seat.ParticipantID}, nil
}

// openTurn publishes a turn for the slot and wakes every blocked WaitTurn call.
func (d *GuestDesk) openTurn(sl slot, req domain.TurnContext) (*openTurn, time.Duration) {
	view := req
	view.TurnState = nil
	view.RecentTurns = withoutThoughts(req.RecentTurns)
	t := &openTurn{
		id:    randomID("turn"),
		stage: req.Phase.Stage,
		view:  view,
		reply: make(chan domain.SpeechTurn, 1),
		left:  make(chan struct{}),
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	st := d.stateLocked(sl)
	st.turn = t
	if st.wake != nil {
		close(st.wake)
		st.wake = nil
	}
	wait := guestTurnWait
	if st.absent {
		wait = guestAbsentWait
	}
	return t, wait
}

// closeTurn ends a turn that nobody answered. A speech that raced in is still returned.
func (d *GuestDesk) closeTurn(sl slot, t *openTurn, absent bool) (domain.SpeechTurn, bool) {
	d.mu.Lock()
	defer d.mu.Unlock()
	st := d.slots[sl]
	if st != nil && st.turn == t {
		st.turn = nil
	}
	var speech domain.SpeechTurn
	var answered bool
	select {
	case speech = <-t.reply:
		answered = true
	default:
		if absent && st != nil {
			st.absent = true
		}
	}
	d.dropIfIdle(sl)
	return speech, answered
}

func (d *GuestDesk) releaseWaiter(sl slot, st *slotState, wake chan struct{}) {
	d.mu.Lock()
	defer d.mu.Unlock()
	if st.wake == wake {
		if st.asleep--; st.asleep == 0 {
			st.wake = nil
		}
	}
	d.dropIfIdle(sl)
}

func (d *GuestDesk) stateLocked(sl slot) *slotState {
	st := d.slots[sl]
	if st == nil {
		st = &slotState{}
		d.slots[sl] = st
	}
	return st
}

// dropIfIdle removes a slot entry once it carries no turn, waiter or absence.
func (d *GuestDesk) dropIfIdle(sl slot) {
	if st := d.slots[sl]; st != nil && st.turn == nil && st.wake == nil && !st.absent {
		delete(d.slots, sl)
	}
}

func guestTurnOf(t *openTurn) GuestTurn {
	view := t.view
	return GuestTurn{TurnID: t.id, Turn: &view}
}
