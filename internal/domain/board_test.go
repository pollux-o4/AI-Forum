package domain_test

import (
	"fmt"
	"math/rand/v2"
	"reflect"
	"testing"

	"ai-forum/internal/domain"
)

// randomForum speaks at random about points that may repeat, be unknown or have the same title.
func randomForum(rng *rand.Rand) []domain.StageEvent {
	acts := []domain.SpeechAct{
		domain.ActPresent, domain.ActClaim, domain.ActRebuttal, domain.ActQuestion, domain.ActEvidence, domain.ActConcession, domain.ActSynthesis,
	}
	events := make([]domain.StageEvent, rng.IntN(40))
	for i := range events {
		ev := domain.StageEvent{
			Seq: int64(i + 1), SpeakerID: fmt.Sprint("p", rng.IntN(4)), SpeechAct: acts[rng.IntN(len(acts))],
			Summary: fmt.Sprint("말", i), IssueID: fmt.Sprint("i", rng.IntN(20)),
		}
		if rng.IntN(3) == 0 {
			ev.Raised = []domain.Issue{{ID: fmt.Sprint("i", rng.IntN(20)), Title: fmt.Sprint(" 쟁 점", rng.IntN(8)), RaisedBy: ev.SpeakerID}}
		}
		if rng.IntN(3) == 0 {
			ev.Evidence = []domain.Evidence{{Summary: fmt.Sprint("근거", i)}}
		}
		events[i] = ev
	}
	return events
}

// receive is what a screen does with the points that changed.
func receive(have, changed domain.Board) domain.Board {
	next := append(domain.Board{}, have...)
	for _, p := range changed {
		found := false
		for i := range next {
			if next[i].ID == p.ID {
				found = true
				if p.Seq > next[i].Seq {
					next[i] = p
				}
			}
		}
		if !found {
			next = append(next, p)
		}
	}
	return next
}

// Sending only what changed loses nothing, for any forum and even when a change arrives twice.
func Test_data_005_changes_add_up_to_the_board(t *testing.T) {
	for seed := range uint64(500) {
		events := randomForum(rand.New(rand.NewPCG(seed, 5)))
		have := domain.Board{}
		for n := range events {
			before := domain.ForumBoard(nil, events[:n])
			now := domain.ForumBoard(nil, events[:n+1])
			if again := domain.ForumBoard(nil, events[:n]); !reflect.DeepEqual(before, again) {
				t.Fatalf("seed %d: a board handed out was changed", seed)
			}
			changed := now.Since(events[n].Seq - 1)
			have = receive(receive(have, changed), changed)
			if len(have) != len(now) || (len(now) > 0 && !reflect.DeepEqual(have, now)) {
				t.Fatalf("seed %d, speech %d:\n got %+v\nwant %+v", seed, n+1, have, now)
			}
			for _, p := range now {
				if len(p.Evidence) > domain.MaxPointEvidence {
					t.Fatalf("seed %d: too much evidence on %s", seed, p.ID)
				}
			}
		}
	}
}

func Test_data_005_rules(t *testing.T) {
	raise := domain.StageEvent{Seq: 1, SpeakerID: "a", SpeechAct: domain.ActPresent, IssueID: "x", Raised: []domain.Issue{{ID: "x", Title: "비용", RaisedBy: "a"}}}
	say := func(seq int64, by string, act domain.SpeechAct) domain.StageEvent {
		return domain.StageEvent{Seq: seq, SpeakerID: by, SpeechAct: act, IssueID: "x", Summary: string(act)}
	}
	for name, c := range map[string]struct {
		said []domain.StageEvent
		want domain.PointStatus
	}{
		"untouched":          {nil, domain.PointOpen},
		"a claim adds only":  {[]domain.StageEvent{say(2, "b", domain.ActClaim)}, domain.PointOpen},
		"disagreement":       {[]domain.StageEvent{say(2, "b", domain.ActRebuttal)}, domain.PointContested},
		"giving way":         {[]domain.StageEvent{say(2, "b", domain.ActRebuttal), say(3, "a", domain.ActConcession)}, domain.PointSettled},
		"reopened":           {[]domain.StageEvent{say(2, "b", domain.ActSynthesis), say(3, "a", domain.ActRebuttal)}, domain.PointContested},
		"unknown is ignored": {[]domain.StageEvent{{Seq: 2, SpeakerID: "b", SpeechAct: domain.ActConcession, IssueID: "y"}}, domain.PointOpen},
	} {
		board := domain.ForumBoard(nil, append([]domain.StageEvent{raise}, c.said...))
		if len(board) != 1 || board[0].Status != c.want {
			t.Errorf("%s: %+v, want %s", name, board, c.want)
		}
	}
}
