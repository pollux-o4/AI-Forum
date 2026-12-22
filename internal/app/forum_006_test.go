package app

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"testing"
	"time"

	"ai-forum/internal/domain"
)

// billedForum is one forum on an orchestrator that charges through the same in-memory ledger.
type billedForum struct {
	t      *testing.T
	ctx    context.Context
	store  *memStore
	ledger *memLedger
	orch   *Orchestrator
}

func newBilledForum(t *testing.T, engine domain.Engine, balance int) *billedForum {
	t.Helper()
	store, ledger := newMemStore(), newMemLedger("acc", balance)
	orch := NewOrchestrator(store, &recordingDriver{}, nil, nil, WithLedger(ledger))
	ctx := context.Background()
	if _, err := orch.CreateSession(ctx, CreateSessionInput{
		ID: "s", OwnerID: "acc", Engine: engine, Topic: "주제", Participants: testParticipants(),
	}); err != nil {
		t.Fatal(err)
	}
	return &billedForum{t: t, ctx: ctx, store: store, ledger: ledger, orch: orch}
}

func (f *billedForum) status() domain.SessionStatus {
	s, err := f.store.GetSession(f.ctx, "s")
	if err != nil {
		f.t.Fatal(err)
	}
	return s.Status
}

func Test_forum_006_gherkin(t *testing.T) {
	runFeature(t, "FORUM-006--allowance-and-paywall.md", func(t *testing.T) steps {
		var forum *billedForum
		var startErr error
		num := func(s string) int {
			n, err := strconv.Atoi(s)
			if err != nil {
				t.Fatal(err)
			}
			return n
		}
		return steps{
			"이용량이 {} 남은 무료 사용자의 포럼이 있다": func(a []string) {
				forum = newBilledForum(t, domain.EngineLight, num(a[0]))
			},
			"이용량이 {} 남은 무료 사용자의 예시 포럼이 있다": func(a []string) {
				forum = newBilledForum(t, domain.EngineDemo, num(a[0]))
			},
			"포럼을 시작하고 발언을 {}번 진행한다": func(a []string) {
				if _, err := forum.orch.StartSession(forum.ctx, "s"); err != nil {
					t.Fatal(err)
				}
				for range num(a[0]) {
					if _, err := forum.orch.StepNext(forum.ctx, "s"); err != nil {
						t.Fatal(err)
					}
				}
			},
			"포럼을 시작한다": func([]string) {
				_, startErr = forum.orch.StartSession(forum.ctx, "s")
			},
			"이용량이 모자란다고 알려 준다": func([]string) {
				if !errors.Is(startErr, domain.ErrAllowanceSpent) {
					t.Fatalf("want an allowance error, got %v", startErr)
				}
			},
			"포럼은 {} 상태다": func(a []string) { expect(t, "status", string(forum.status()), a[0]) },
			"이용량이 {} 남는다": func(a []string) {
				expect(t, "credits left", forum.ledger.left("acc"), num(a[0]))
			},
		}
	})
}

// A forum that has used its speeches finishes with proceedings and is not charged again (FORUM-006).
func Test_forum_006_forum_at_speech_limit_finishes_with_proceedings(t *testing.T) {
	forum := newBilledForum(t, domain.EngineLight, 100)
	if _, err := forum.orch.StartSession(forum.ctx, "s"); err != nil {
		t.Fatal(err)
	}
	for i := range maxHostedTurns {
		err := forum.store.AppendStageEvent(forum.ctx, domain.StageEvent{
			ID: fmt.Sprintf("ev-%d", i), SessionID: "s", SchemaVersion: domain.SchemaVersion, Seq: int64(i + 1),
			PhaseID: "phase-keynote", Stage: domain.StageKeynote, SpeakerID: "p-a", SpeechAct: domain.ActClaim,
			Summary: "요약", Body: "발언", Timestamp: time.Now().UTC(),
		})
		if err != nil {
			t.Fatal(err)
		}
	}

	snap, err := forum.orch.StepNext(forum.ctx, "s")
	if err != nil {
		t.Fatalf("a forum at the limit must finish, got %v", err)
	}
	expect(t, "status", snap.Session.Status, domain.StatusCompleted)
	if snap.Proceedings == nil {
		t.Fatal("finished forum has no proceedings")
	}
	if err := snap.Proceedings.Validate(); err != nil {
		t.Fatalf("proceedings invalid: %v", err)
	}
	expect(t, "credits left after start", forum.ledger.left("acc"), 95)
}
