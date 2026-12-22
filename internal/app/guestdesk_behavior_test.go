package app

import (
	"ai-forum/internal/domain"
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
	"unicode/utf8"
)

func TestForum005(t *testing.T) {
	runFeature(t, "FORUM-005--guest-seats.md", func(t *testing.T) steps {
		w := newGuestWorld(t)
		return steps{
			"손님이 {} 자리에 앉아 있다": func(a []string) { w.sit(a[0]) },
			`{}의 차례에 손님이 "비용부터 봅시다"라고 말한다`: func(a []string) {
				w.turn(a[0])
				w.waitTurn(a[0])
				w.must(w.desk.Speak(w.ctx, w.keys[a[0]], GuestSpeech{TurnID: w.turnIDs[a[0]], Body: "비용부터 봅시다"}))
				w.collect()
			},
			`발언은 "비용부터 봅시다"이다`: func([]string) { expect(t, "body", w.speech.Body, "비용부터 봅시다") },
			"{}의 차례가 온다": func(a []string) {
				w.turn(a[0])
				w.collect()
			},
			`발언은 "원래 연사의 말"이다`: func([]string) { expect(t, "body", w.speech.Body, houseBody) },
			`{}의 차례에 손님이 답하지 않는다`: func(a []string) {
				w.turn(a[0])
				w.waitTurn(a[0])
				w.timers.awaitArmed(guestTurnWait)
				w.timers.expire(guestTurnWait)
				w.collect()
			},
			"늦게 온 발언은 거절된다": func([]string) {
				err := w.desk.Speak(w.ctx, w.keys["s1"], GuestSpeech{TurnID: w.turnIDs["s1"], Body: "늦었다"})
				expect(t, "late speech rejected", errors.Is(err, ErrTurnClosed), true)
			},
			"다른 손님이 {} 자리를 고른다": func(a []string) {
				_, err := w.desk.Join(w.ctx, w.code, "다른 손님", a[0])
				expect(t, "taken", errors.Is(err, domain.ErrSeatTaken), true)
				w.err = err
			},
			"자리가 찼다고 알려 준다": func([]string) {
				expect(t, "seat full message", errors.Is(w.err, domain.ErrSeatTaken), true)
			},
		}
	})
}

func TestGuestAbsentGetsShortWait(t *testing.T) {
	w := newGuestWorld(t)
	w.sit("s1")

	// First turn: the guest never calls WaitTurn, so it times out after the full wait.
	w.turn("s1")
	w.timers.awaitArmed(guestTurnWait)
	w.timers.expire(guestTurnWait)
	w.collect()
	expect(t, "house spoke", w.speech.Body, houseBody)

	// Next turn: still absent, so the seat only waits the short time.
	w.turn("s1")
	w.timers.awaitArmed(guestAbsentWait)
	w.timers.expire(guestAbsentWait)
	w.collect()

	// Once the guest calls WaitTurn again, it is present and gets the full wait.
	w.turn("s1")
	w.waitTurn("s1")
	w.timers.awaitArmed(guestTurnWait)
	w.must(w.desk.Speak(w.ctx, w.keys["s1"], GuestSpeech{TurnID: w.turnIDs["s1"], Body: "돌아왔다"}))
	w.collect()
	expect(t, "guest spoke", w.speech.Body, "돌아왔다")
	expect(t, "house calls", w.house.count(), 2)
}

func TestConcurrentSeatsSpeakInParallelAndLeaveNoState(t *testing.T) {
	w := newGuestWorld(t)
	w.sit("s1")
	w.sit("s2")

	var wg sync.WaitGroup
	results := make(map[string]chan turnResult)
	for _, id := range []string{"s1", "s2"} {
		id := id
		ch := make(chan turnResult, 1)
		results[id] = ch
		wg.Add(1)
		go func() {
			defer wg.Done()
			s, err := w.desk.GenerateTurn(w.ctx, domain.TurnContext{
				SessionID: "s",
				Speaker:   domain.Participant{ID: id, Role: domain.RolePresenter},
				Phase:     domain.PhaseSpec{Stage: domain.StagePresentation},
			})
			ch <- turnResult{s, err}
		}()
	}
	for _, id := range []string{"s1", "s2"} {
		w.waitTurn(id)
	}
	for _, id := range []string{"s2", "s1"} {
		w.must(w.desk.Speak(w.ctx, w.keys[id], GuestSpeech{TurnID: w.turnIDs[id], Body: "말 " + id}))
	}
	wg.Wait()
	for _, id := range []string{"s1", "s2"} {
		r := <-results[id]
		w.must(r.err)
		expect(t, id+" speaker", r.turn.SpeakerID, id)
		expect(t, id+" body", r.turn.Body, "말 "+id)
	}
	w.desk.mu.Lock()
	leaked := len(w.desk.slots)
	w.desk.mu.Unlock()
	expect(t, "slot entries after turns", leaked, 0)
}

func TestSeatKeysAreScopedToTheirOwnSeat(t *testing.T) {
	w := newGuestWorld(t)
	w.sit("s1")
	w.sit("s2")
	w.turn("s1")
	w.waitTurn("s1")

	// s2's key cannot answer s1's turn, even with the right turn id.
	err := w.desk.Speak(w.ctx, w.keys["s2"], GuestSpeech{TurnID: w.turnIDs["s1"], Body: "가로채기"})
	expect(t, "other seat rejected", errors.Is(err, ErrTurnClosed), true)

	w.must(w.desk.Speak(w.ctx, w.keys["s1"], GuestSpeech{TurnID: w.turnIDs["s1"], Body: "내 차례"}))
	w.collect()
	expect(t, "own turn spoke", w.speech.Body, "내 차례")
}

func TestLeaveMidTurnReturnsSeatToHouse(t *testing.T) {
	w := newGuestWorld(t)
	w.sit("s1")
	w.turn("s1")
	w.waitTurn("s1")
	w.must(w.desk.Leave(w.ctx, w.keys["s1"]))
	w.collect()
	expect(t, "house took over", w.speech.Body, houseBody)
	w.desk.mu.Lock()
	leaked := len(w.desk.slots)
	w.desk.mu.Unlock()
	expect(t, "slot entries after leave", leaked, 0)
}

func TestWaitTurnHidesOtherSpeakersThoughts(t *testing.T) {
	w := newGuestWorld(t)
	w.sit("s1")
	ch := make(chan turnResult, 1)
	go func() {
		s, err := w.desk.GenerateTurn(w.ctx, domain.TurnContext{
			SessionID:   "s",
			Speaker:     domain.Participant{ID: "s1", Role: domain.RolePresenter},
			Phase:       domain.PhaseSpec{Stage: domain.StagePanel},
			TurnState:   &domain.ReusableTurnState{ParticipantID: "s2"},
			RecentTurns: []domain.SpeechTurn{{SpeakerID: "s2", Body: "공개", InnerThought: "비공개"}},
		})
		ch <- turnResult{s, err}
	}()
	got, err := w.desk.WaitTurn(w.ctx, w.keys["s1"])
	w.must(err)
	expect(t, "recent turn kept", got.Turn.RecentTurns[0].Body, "공개")
	expect(t, "thought stripped", got.Turn.RecentTurns[0].InnerThought, "")
	expect(t, "engine state stripped", got.Turn.TurnState == nil, true)
	w.must(w.desk.Speak(w.ctx, w.keys["s1"], GuestSpeech{TurnID: got.TurnID, Body: "답"}))
	r := <-ch
	w.must(r.err)
}

func TestSpeechValidationKeepsTurnOpen(t *testing.T) {
	w := newGuestWorld(t)
	w.sit("s1")
	w.turn("s1")
	w.waitTurn("s1")
	key, id := w.keys["s1"], w.turnIDs["s1"]

	if err := w.desk.Speak(w.ctx, key, GuestSpeech{TurnID: id, Body: "  "}); err == nil {
		t.Fatal("empty body accepted")
	}
	long := strings.Repeat("가", guestBodyMaxRunes+1)
	if err := w.desk.Speak(w.ctx, key, GuestSpeech{TurnID: id, Body: long}); err == nil {
		t.Fatal("over-long body accepted")
	}
	w.must(w.desk.Speak(w.ctx, key, GuestSpeech{TurnID: id, Act: "shout", Body: strings.Repeat("나", 130)}))
	w.collect()
	expect(t, "unknown act derived by stage", w.speech.Act, domain.ActPresent)
	expect(t, "summary defaults to 120 runes", utf8.RuneCountInString(w.speech.Summary), guestSummaryRunes)
}

func TestJoinValidationAndFirstFreeSeat(t *testing.T) {
	w := newGuestWorld(t)
	code, _, err := w.desk.Invite(w.ctx, "s")
	w.must(err)

	for _, name := range []string{"", "  ", strings.Repeat("이", guestNameMaxRunes+1)} {
		if _, err := w.desk.Join(w.ctx, code, name, ""); err == nil {
			t.Fatalf("name %q accepted", name)
		}
	}
	if _, err := w.desk.Join(w.ctx, "틀린 코드", "손님", ""); err == nil {
		t.Fatal("bad code accepted")
	}
	if _, err := w.desk.Join(w.ctx, code, "손님", "mod"); err == nil {
		t.Fatal("moderator seat accepted")
	}

	first, err := w.desk.Join(w.ctx, code, "첫 손님", "")
	w.must(err)
	second, err := w.desk.Join(w.ctx, code, "둘째 손님", "")
	w.must(err)
	expect(t, "first free seat is s1", first.You.ID, "s1")
	expect(t, "next free seat is s2", second.You.ID, "s2")
	_, err = w.desk.Join(w.ctx, code, "셋째 손님", "")
	expect(t, "full room", errors.Is(err, domain.ErrSeatTaken), true)

	w.desk.Invite(w.ctx, "s") // a new invitation replaces the old one
	_, err = w.desk.Join(w.ctx, code, "늦은 손님", "")
	expect(t, "replaced code rejected", err != nil, true)
}

// Two calls may wait on one seat, as when a client reconnects. One giving up must not strand the other.
func TestWaiterGivingUpLeavesTheOtherAwake(t *testing.T) {
	w := newGuestWorld(t)
	w.sit("s1")
	other := make(chan GuestTurn, 1)
	go func() {
		turn, _ := w.desk.WaitTurn(w.ctx, w.keys["s1"])
		other <- turn
	}()
	w.timers.awaitArmed(guestPollWait)

	gone, giveUp := context.WithCancel(w.ctx)
	left := make(chan struct{})
	go func() {
		defer close(left)
		_, _ = w.desk.WaitTurn(gone, w.keys["s1"])
	}()
	w.timers.awaitArmed(guestPollWait)
	giveUp()
	<-left

	w.turn("s1")
	if got := <-other; got.Waiting {
		t.Fatal("the remaining call was not given its turn")
	}
}
