package app

import (
	"ai-forum/internal/domain"
	"context"
	"errors"
	"fmt"
	"os"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
)

var (
	gherkinBlock = regexp.MustCompile("(?s)```gherkin\n(.*?)```")
	gherkinStep  = regexp.MustCompile(`^(?:Given|When|Then|And) (.+)$`)
)

// steps maps a sentence to its action. "{}" matches one quoted name or one number.
type steps map[string]func(args []string)

// runFeature executes the scenarios written in a spec, so the spec and the behavior cannot drift.
func runFeature(t *testing.T, spec string, define func(t *testing.T) steps) {
	t.Helper()
	runFeatures(t, define, spec)
}

// runFeatures runs several specs that share their sentences; every sentence must be used somewhere.
func runFeatures(t *testing.T, define func(t *testing.T) steps, specs ...string) {
	t.Helper()
	unused := map[string]bool{}
	for sentence := range define(t) {
		unused[sentence] = true
	}
	for _, spec := range specs {
		for _, scenario := range scenariosOf(t, spec) {
			name, body, _ := strings.Cut(scenario, "\n")
			t.Run(name, func(t *testing.T) { runScenario(t, define(t), body, unused) })
		}
	}
	for sentence := range unused {
		t.Errorf("unused step definition: %s", sentence)
	}
}

func scenariosOf(t *testing.T, spec string) []string {
	t.Helper()
	doc, err := os.ReadFile("../../specs/behavior/" + spec)
	if err != nil {
		t.Fatal(err)
	}
	block := gherkinBlock.FindSubmatch(doc)
	if block == nil {
		t.Fatalf("%s has no gherkin block", spec)
	}
	scenarios := strings.Split(string(block[1]), "Scenario: ")[1:]
	if len(scenarios) == 0 {
		t.Fatalf("%s has no scenario", spec)
	}
	return scenarios
}

func runScenario(t *testing.T, defined steps, body string, unused map[string]bool) {
	t.Helper()
	for line := range strings.Lines(body) {
		step := gherkinStep.FindStringSubmatch(strings.TrimSpace(line))
		if step == nil {
			continue
		}
		matched := false
		for sentence, run := range defined {
			if m := sentencePattern(sentence).FindStringSubmatch(step[1]); m != nil {
				run(captured(m[1:]))
				matched = true
				delete(unused, sentence)
				break
			}
		}
		if !matched {
			t.Fatalf("undefined step: %s", step[1])
		}
	}
}

// captured joins the quoted and the bare group of each "{}"; only one of them matched.
func captured(groups []string) []string {
	args := make([]string, 0, len(groups)/2)
	for pair := range slices.Chunk(groups, 2) {
		args = append(args, pair[0]+pair[1])
	}
	return args
}

// particles change with the word before them, so "{}이" also matches "{}가".
var particles = strings.NewReplacer(
	`\{\}이다`, `{}이다`, `\{\}이 `, `{}(?:이|가) `, `\{\}가 `, `{}(?:이|가) `, `\{\}를 `, `{}(?:을|를) `, `\{\}와 `, `{}(?:과|와) `, `\{\}`, `{}`,
)

func sentencePattern(sentence string) *regexp.Regexp {
	pattern := particles.Replace(regexp.QuoteMeta(sentence))
	return regexp.MustCompile("^" + strings.ReplaceAll(pattern, "{}", `(?:"([^"]+)"|(\S+?))`) + "$")
}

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
			"포럼은 {} 상태다": func(a []string) { expect(t, "status", string(w.session().Status), a[0]) },
			"지금은 {} 단계다": func(a []string) { expect(t, "stage", string(w.session().CurrentStage), a[0]) },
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
			"무대에 발언이 {}번 나온다": func(a []string) {
				events, err := w.store.ListStageEvents(w.ctx, "s", 0)
				w.must(err)
				expect(t, "events", len(events), w.count(a[0]))
			},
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
