package app

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"ai-forum/internal/domain"
)

// forumWorld is one forum whose speaker can be held mid-turn.
type forumWorld struct {
	*Orchestrator
	t      *testing.T
	ctx    context.Context
	store  *memStore
	driver *blockingDriver
	before domain.ForumSession
}

func newForumWorld(t *testing.T) *forumWorld {
	store, driver := newMemStore(), newBlockingDriver()
	w := &forumWorld{NewOrchestrator(store, driver, nil, nil), t, context.Background(), store, driver, domain.ForumSession{}}
	snap, err := w.CreateSession(w.ctx, CreateSessionInput{ID: "s", Topic: "주제", Participants: testParticipants()})
	w.must(err)
	w.before = snap.Session
	return w
}

func (w *forumWorld) must(err error) {
	w.t.Helper()
	if err != nil {
		w.t.Fatal(err)
	}
}

func (w *forumWorld) count(arg string) int {
	n, err := strconv.Atoi(arg)
	w.must(err)
	return n
}

func (w *forumWorld) put(status domain.SessionStatus, stage domain.Stage) {
	s := w.before
	s.Participants = slices.Clone(s.Participants)
	s.Status, s.CurrentStage = status, stage
	s.CurrentPhaseIndex = slices.IndexFunc(s.Blueprint.Phases, func(p domain.PhaseSpec) bool { return p.Stage == stage })
	w.must(w.store.SaveSession(w.ctx, s))
}

func (w *forumWorld) intervene(iv domain.Intervention) {
	w.t.Helper()
	_, err := w.ApplyIntervention(w.ctx, "s", iv)
	w.must(err)
}

// duringTurn runs change after the speaker has started and before the turn is delivered.
func (w *forumWorld) duringTurn(change func()) {
	w.t.Helper()
	done := make(chan error, 1)
	go func() { _, err := w.StepNext(w.ctx, "s"); done <- err }()
	<-w.driver.entered
	change()
	close(w.driver.release)
	w.must(<-done)
}

func (w *forumWorld) session() domain.ForumSession {
	s, err := w.store.GetSession(w.ctx, "s")
	w.must(err)
	return s
}

func (w *forumWorld) react(id string, votes, comments int) {
	_, err := w.UpvoteQaItem(w.ctx, "s", id, "voter", votes)
	w.must(err)
	for i := range comments {
		_, err := w.AddQaContribution(w.ctx, "s", id, domain.AudienceContribution{
			ID: fmt.Sprintf("%s-%d", id, i), AuthorID: "a", Kind: domain.ContributionExperience, Body: "경험",
		})
		w.must(err)
	}
}

func (w *forumWorld) ask(id string, votes, comments int) {
	_, err := w.SubmitQaItem(w.ctx, "s", domain.QaBoardItem{ID: id, Kind: domain.QuestionDeeper, Prompt: id})
	w.must(err)
	w.react(id, votes, comments)
}

func (w *forumWorld) merge(source, target string) {
	_, err := w.MergeQaItems(w.ctx, "s", target, source)
	w.must(err)
}

func (w *forumWorld) expectSpeeches(args []string) {
	w.t.Helper()
	events, err := w.store.ListStageEvents(w.ctx, "s", 0)
	w.must(err)
	expect(w.t, "speeches", len(events), w.count(args[0]))
}

func expect[T comparable](t *testing.T, what string, got, want T) {
	t.Helper()
	if got != want {
		t.Fatalf("%s = %v, want %v", what, got, want)
	}
}

func Test_forum_001_gherkin(t *testing.T) {
	runFeature(t, "FORUM-001--session-lifecycle.md", func(t *testing.T) steps {
		w := newForumWorld(t)
		pause := domain.Intervention{Kind: domain.InterventionPause}
		var waits []time.Duration
		speak := func(id string, letters int) domain.SessionSnapshot {
			events, err := w.store.ListStageEvents(w.ctx, "s", 0)
			w.must(err)
			w.must(w.store.AppendStageEvent(w.ctx, domain.StageEvent{ID: id, SessionID: "s", Seq: int64(len(events) + 1), Body: strings.Repeat("말", letters)}))
			snap, err := w.store.LoadSessionSnapshot(w.ctx, "s")
			w.must(err)
			return snap
		}
		return steps{
			"진행 중인 포럼이 있다": func([]string) { w.put(domain.StatusRunning, domain.StageKeynote) },
			"끝난 포럼이 있다":    func([]string) { w.put(domain.StatusCompleted, domain.StageQA) },
			"질문 {}만 남은 질의응답 중이다": func(a []string) {
				w.put(domain.StatusRunning, domain.StageQA)
				w.ask(a[0], 1, 0)
			},
			"일시정지한다":            func([]string) { w.intervene(pause) },
			"발언을 만드는 동안 일시정지한다": func([]string) { w.duringTurn(func() { w.intervene(pause) }) },
			"발언을 만드는 동안 논조를 {} 올린다": func(a []string) {
				w.duringTurn(func() {
					w.intervene(domain.Intervention{Kind: domain.InterventionAdjustTone, ToneOffset: w.count(a[0])})
				})
			},
			"발언을 만드는 동안 단계 {}를 끼워 넣는다": func(a []string) {
				w.duringTurn(func() {
					w.intervene(domain.Intervention{
						Kind: domain.InterventionInsertPhase, Payload: map[string]any{"id": a[0], "title": "보충"},
					})
				})
			},
			"발언을 만드는 동안 패널 {}를 초청한다": func(a []string) {
				w.duringTurn(func() {
					w.intervene(domain.Intervention{
						Kind: domain.InterventionSummonGuest, TargetID: a[0], Payload: map[string]any{"name": "초청자"},
					})
				})
			},
			"발언을 만드는 동안 다음 단계로 넘긴다": func([]string) {
				w.duringTurn(func() { w.intervene(domain.Intervention{Kind: domain.InterventionAdvancePhase}) })
			},
			"자동으로 진행하는 포럼이 있다": func([]string) {
				w.before.ControlMode = domain.ModeAuto // no loop runs behind the scenario; its steps drive the forum
				w.put(domain.StatusRunning, domain.StagePanel)
				w.pace = time.Second
				w.waitFunc = func(_ context.Context, d time.Duration) error { waits = append(waits, d); return nil }
			},
			"발언을 만들지 못한다": func([]string) {
				w.Orchestrator.driver = &recordingDriver{fn: func(domain.TurnContext) (domain.SpeechTurn, error) {
					return domain.SpeechTurn{}, errors.New("no model")
				}}
				w.autoPlay(w.ctx, "s")
			},
			"연사가 {}자와 {}자를 차례로 말한다": func(a []string) {
				for i, letters := range a {
					w.must(w.letRead(w.ctx, speak(fmt.Sprint("speech-", i), w.count(letters))))
				}
			},
			"{}자 뒤에 더 오래 기다린다": func([]string) { expect(t, "longer", len(waits) == 2 && waits[1] > waits[0], true) },
			"기다리는 동안 {}자 발언이 새로 나온다": func(a []string) {
				record := w.waitFunc
				w.waitFunc = func(ctx context.Context, d time.Duration) error {
					if len(waits) == 0 {
						speak("interruption", w.count(a[0]))
					}
					return record(ctx, d)
				}
				w.must(w.letRead(w.ctx, speak("first", 10)))
			},
			"다음 발언 전에 {}자를 읽을 시간을 기다린다": func(a []string) {
				expect(t, "last wait", waits[len(waits)-1], readingTime(w.pace, strings.Repeat("말", w.count(a[0]))))
			},
			"연사 {}명이 발표할 차례다": func(a []string) {
				w.put(domain.StatusRunning, domain.StagePresentation)
				expect(t, "presenters", len(presentersOf(w.session())), w.count(a[0]))
				close(w.driver.release)
			},
			"다음 발언으로 넘긴다": func([]string) {
				_, err := w.StepNext(w.ctx, "s")
				w.must(err)
			},
			"무대에 발언이 {}번 나온다": w.expectSpeeches,
			"포럼은 {} 상태다":      func(a []string) { expect(t, "status", string(w.session().Status), a[0]) },
			"지금은 {} 단계다":      func(a []string) { expect(t, "stage", string(w.session().CurrentStage), a[0]) },
			"패널의 도발 수준이 {} 올라 있다": func(a []string) {
				for i, p := range w.before.Participants {
					if p.Role != domain.RolePresenter && p.Role != domain.RoleGuestPanelist {
						continue
					}
					want := min(100, p.Perspective.ProvocationLevel+w.count(a[0]))
					expect(t, p.ID, w.session().Participants[i].Perspective.ProvocationLevel, want)
				}
			},
			"단계 {}가 있다": func(a []string) {
				found := slices.ContainsFunc(w.session().Blueprint.Phases, func(p domain.PhaseSpec) bool { return p.ID == a[0] })
				expect(t, "phase present", found, true)
			},
			"참여자 {}가 있다": func(a []string) {
				_, found := findParticipantByID(w.session().Participants, a[0])
				expect(t, "participant present", found, true)
			},
		}
	})
}

func Test_forum_002_gherkin(t *testing.T) {
	runFeature(t, "FORUM-002--audience-qa-board.md", func(t *testing.T) steps {
		w := newForumWorld(t)
		item := func(id string) domain.QaBoardItem {
			got, err := w.store.GetQaItem(w.ctx, "s", id)
			w.must(err)
			return got
		}
		return steps{
			"추천 {}개와 의견 {}개를 받은 질문 {}가 있다": func(a []string) { w.ask(a[2], w.count(a[0]), w.count(a[1])) },
			"질의응답 중이고 추천 {}개를 받은 질문 {}가 있다": func(a []string) {
				w.put(domain.StatusRunning, domain.StageQA)
				w.ask(a[1], w.count(a[0]), 0)
			},
			"{}를 {}에 합친다": func(a []string) { w.merge(a[0], a[1]) },
			"{}를 보류한다": func(a []string) {
				_, err := w.DeferQaItem(w.ctx, "s", a[0])
				w.must(err)
			},
			"{}에 답변한다": func(a []string) {
				_, err := w.AnswerQaItem(w.ctx, "s", a[0], domain.HigherOrderAnswer{SpeakerID: "p-a", ElevatedSynthesis: "답"})
				w.must(err)
			},
			"아직 답변이 없는 {}에 답변을 요청한다": func(a []string) {
				close(w.driver.release)
				_, err := w.RequestAnswer(w.ctx, "s", a[0], "")
				w.must(err)
			},
			"{}에 다시 답변을 요청하면 거절된다": func(a []string) {
				_, err := w.RequestAnswer(w.ctx, "s", a[0], "")
				expect(t, "closed", errors.Is(err, ErrQuestionClosed), true)
			},
			"무대에 발언이 {}번 나온다": w.expectSpeeches,
			"답변을 만드는 동안 {}가 추천 {}개와 의견 {}개를 받는다": func(a []string) {
				w.duringTurn(func() { w.react(a[0], w.count(a[1]), w.count(a[2])) })
			},
			"답변을 만드는 동안 {}를 {}에 합친다": func(a []string) { w.duringTurn(func() { w.merge(a[0], a[1]) }) },
			"{}의 추천은 {}개, 의견은 {}개다": func(a []string) {
				expect(t, "votes", item(a[0]).Upvotes, w.count(a[1]))
				expect(t, "comments", len(item(a[0]).Contributions), w.count(a[2]))
			},
			"{}는 {} 상태다": func(a []string) { expect(t, "status", string(item(a[0]).Status), a[1]) },
		}
	})
}
