package app

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"testing/quick"
	"time"

	"ai-forum/internal/domain"
)

// panelWorld is a forum whose two presenters each raised one point and now debate them.
type panelWorld struct {
	*Orchestrator
	t       *testing.T
	ctx     context.Context
	store   *memStore
	driver  *recordingDriver
	model   *cannedModel
	act     atomic.Value // the act of every next speech; drafts read it from their own goroutine
	next    string       // the follow-up forum
	started chan struct{}
}

func newPanelWorld(t *testing.T) *panelWorld {
	w := &panelWorld{t: t, ctx: context.Background(), store: newMemStore(), model: &cannedModel{answer: "{}"}, started: make(chan struct{}, 100)}
	w.driver = &recordingDriver{fn: w.say}
	w.act.Store(domain.ActClaim)
	w.restart()
	return w
}

func (w *panelWorld) say(req domain.TurnContext) (domain.SpeechTurn, error) {
	w.started <- struct{}{}
	said := fmt.Sprintf("%s의 %s 이야기 %d", req.Speaker.ID, req.Phase.Stage, len(req.RecentTurns))
	turn := domain.SpeechTurn{Act: w.act.Load().(domain.SpeechAct), Summary: said, Body: said}
	if req.Phase.Stage == domain.StagePresentation {
		turn.NewIssues = []domain.Issue{{Title: req.Speaker.Subtopic}}
	}
	return turn, nil
}

func (w *panelWorld) restart() {
	w.Orchestrator = NewOrchestrator(w.store, w.driver, nil, nil, WithConcluder(NewAnalyst(w.model, nil, nil)))
}

func (w *panelWorld) must(err error) {
	w.t.Helper()
	if err != nil {
		w.t.Fatal(err)
	}
}

func (w *panelWorld) debate(titles ...string) {
	w.t.Helper()
	speakers := testParticipants()
	for i, title := range titles {
		speakers[i].Subtopic = title
	}
	_, err := w.CreateSession(w.ctx, CreateSessionInput{ID: "s", Topic: "이사", Participants: speakers})
	w.must(err)
	for w.snap("s").Session.CurrentStage != domain.StagePanel {
		w.step("s")
	}
}

func (w *panelWorld) snap(id string) domain.SessionSnapshot {
	w.t.Helper()
	snap, err := w.store.LoadSessionSnapshot(w.ctx, id)
	w.must(err)
	return snap
}

func (w *panelWorld) step(id string) domain.StageEvent {
	w.t.Helper()
	snap, err := w.StepNext(w.ctx, id)
	w.must(err)
	return lastSpeech(snap)
}

func (w *panelWorld) speakOn(title string, act domain.SpeechAct) {
	w.t.Helper()
	w.act.Store(act)
	ev := w.step("s")
	p, _ := w.snap("s").Points.Point(ev.IssueID)
	expect(w.t, "point", p.Title, title)
}

func (w *panelWorld) status(id, title string) string {
	for _, p := range w.snap(id).Points {
		if p.Title == title {
			return string(p.Status)
		}
	}
	return ""
}

// read plays one speech in auto mode and returns once the next one is being written.
func (w *panelWorld) read() {
	_, err := w.mutateSession(w.ctx, "s", func(s *domain.ForumSession) error { s.ControlMode = domain.ModeAuto; return nil })
	w.must(err)
	for len(w.started) > 0 {
		<-w.started
	}
	ctx, leave := context.WithCancel(w.ctx)
	w.pace = time.Second
	w.waitFunc = func(context.Context, time.Duration) error {
		<-w.started // the speech being read
		<-w.started // the one written meanwhile
		leave()
		return ctx.Err()
	}
	w.autoPlay(ctx, "s")
}

func Test_forum_012_gherkin(t *testing.T) {
	runFeature(t, "FORUM-012--compounding-discussion.md", func(t *testing.T) steps {
		w := newPanelWorld(t)
		return steps{
			"쟁점 {}와 {}가 나온 토의가 있다": func(a []string) { w.debate(a...) },
			"연사가 {}에 반박한다":         func(a []string) { w.speakOn(a[0], domain.ActRebuttal) },
			"연사가 {}를 받아들인다":        func(a []string) { w.speakOn(a[0], domain.ActConcession) },
			"다음 연사는 {}를 다룬다":       func(a []string) { w.speakOn(a[0], domain.ActClaim) },
			"{}는 {} 상태다":           func(a []string) { expect(t, a[0], w.status("s", a[0]), a[1]) },
			"연사들이 모든 쟁점을 받아들인다": func([]string) {
				w.act.Store(domain.ActConcession)
				w.step("s")
				w.step("s")
			},
			"지금은 {} 단계다": func(a []string) { expect(t, "stage", string(w.snap("s").Session.CurrentStage), a[0]) },
			"서버가 다시 켜진다": func([]string) { w.restart() },
			"그 연사는 자기가 한 말을 알고 있다": func([]string) {
				said := lastSpeech(w.snap("s"))
				req, err := w.nominatedTurn(w.snap("s"), domain.PhaseSpec{}, domain.Intervention{TargetID: said.SpeakerID})
				w.must(err)
				expect(t, "remembers", slices.Contains(req.Own.Said, said.Summary), true)
			},
			"포럼이 끝까지 진행된다": func([]string) {
				for w.snap("s").Session.Status != domain.StatusCompleted {
					w.step("s")
				}
			},
			"결론을 만들 때 모든 발표와 쟁점을 본다": func([]string) {
				snap, asked := w.snap("s"), w.model.asked[0].User
				for _, ev := range snap.StageEvents {
					if ev.SpeechAct == domain.ActPresent && !strings.Contains(asked, ev.Body) {
						t.Fatalf("missing proposal %q in %s", ev.Body, asked)
					}
				}
				for _, p := range snap.Points {
					expect(t, p.Title, strings.Contains(asked, p.Title), true)
				}
			},
			"결과 {}와 함께 후속 포럼을 연다": func(a []string) {
				snap, err := w.CreateSpinOff(w.ctx, "s", FollowUp{Outcome: a[0]})
				w.must(err)
				w.next = snap.Session.ID
			},
			"후속 포럼에서 {}는 {} 상태다": func(a []string) { expect(t, a[0], w.status(w.next, a[0]), a[1]) },
			"후속 포럼의 연사는 {}를 안다": func(a []string) {
				opened := w.step(w.next)
				expect(t, "the audience hears it too", strings.Contains(opened.Body, a[0]), true)
				turns, err := w.nextTurns(w.snap(w.next), nil)
				w.must(err)
				expect(t, "outcome", turns[0].Frame.Carried.Outcome, a[0])
				expect(t, "inherited points", len(turns[0].Board), 2)
			},
			"사용자가 발언을 읽는다": func([]string) { w.act.Store(domain.ActRebuttal); w.read() },
			"다음 발언은 기다리지 않고 나온다": func([]string) {
				before := len(w.driver.requests)
				w.step("s")
				expect(t, "speeches written after reading", len(w.driver.requests), before)
			},
			"사용자가 쟁점 {}를 추가한다": func(a []string) {
				_, err := w.ApplyIntervention(w.ctx, "s", domain.Intervention{Kind: domain.InterventionInjectIssue, Content: a[0]})
				w.must(err)
			},
		}
	})
}

// Whatever the speakers say, a panel ends within its limit, everyone speaks, nobody answers their own
// last word, and no point is argued beyond its limit.
func Test_forum_012_panel_always_ends(t *testing.T) {
	acts := panelRule.acts
	check := func(choices []uint8, crowd uint8) bool {
		w := newPanelWorld(t)
		speakers := make([]domain.Participant, 2+int(crowd%4))
		for i := range speakers {
			speakers[i] = domain.Participant{
				ID: fmt.Sprint("p", i), Name: fmt.Sprint("연사", i), Role: domain.RolePresenter, Subtopic: fmt.Sprint("쟁점", i),
				Perspective: domain.Perspective{Lens: fmt.Sprint("관점", i)},
			}
		}
		_, err := w.CreateSession(w.ctx, CreateSessionInput{ID: "s", Topic: "이사", Participants: speakers})
		w.must(err)
		spoke := map[string]int{}
		for turn := 0; w.snap("s").Session.CurrentStage != domain.StageQA; turn++ {
			if len(choices) > 0 {
				w.act.Store(acts[int(choices[turn%len(choices)])%len(acts)])
			}
			before := w.snap("s")
			ev := w.step("s")
			if ev.Stage != domain.StagePanel {
				continue
			}
			spoke[ev.SpeakerID]++
			if p, ok := before.Points.Point(ev.IssueID); ok && (p.LastBy() == ev.SpeakerID || p.Moves >= domain.MaxMoves) {
				return false
			}
		}
		total := 0
		for _, n := range spoke {
			total += n
		}
		return len(spoke) == len(speakers) && total <= max(4, 2*len(speakers))
	}
	if err := quick.Check(check, &quick.Config{MaxCount: 60}); err != nil {
		t.Fatal(err)
	}
}

// A question is asked once however many wait for it, and a changed question is a different one.
func Test_forum_012_prepared_once(t *testing.T) {
	var a ahead[int]
	release, calls := make(chan struct{}), make(chan struct{}, 10)
	work := func(context.Context) (int, error) { calls <- struct{}{}; <-release; return 7, nil }
	key := question(domain.TurnContext{Topic: "하나"})
	a.start(key, work)
	got := make(chan int, 3)
	for range 3 {
		go func() { v, _ := a.result(context.Background(), key, work); got <- v }()
	}
	close(release)
	for range 3 {
		expect(t, "answer", <-got, 7)
	}
	expect(t, "calls", len(calls), 1)
	expect(t, "same question", key == question(domain.TurnContext{Topic: "둘"}), false)
	a.only()
	expect(t, "jobs left", len(a.jobs), 0)
}
