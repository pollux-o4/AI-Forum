package app

import (
	"ai-forum/internal/domain"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"math/rand/v2"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"testing/synctest"
	"time"
)

// 검증: FORUM-007, FORUM-008, DATA-004.

func tripBrief(w *roomWorld, winner string) *domain.Brief {
	other := map[string]string{"제주도": "부산", "부산": "제주도"}[winner]
	option := func(id, title string, score int) domain.Option {
		return domain.Option{ID: id, Title: title, Scores: []domain.OptionScore{
			{CriterionID: "cost", Score: score}, {CriterionID: "rest", Score: score},
		}}
	}
	return &domain.Brief{
		DecisionDraft: domain.DecisionDraft{
			Criteria: []domain.Criterion{{ID: "cost", Name: "비용", Weight: 1}, {ID: "rest", Name: "쉼", Weight: 1}},
			Options:  []domain.Option{option("win", winner, 5), option("lose", other, 2)},
		},
		Jobs: map[string][]domain.JobPlan{"win": {{To: w.ids["뮤즈"], Title: "숙소 찾기", DoneWhen: "예약 링크가 있다"}}},
	}
}

func roomSteps(t *testing.T) steps {
	w := newRoomWorld(t)
	giveAll := func(text string) { w.act(domain.Post{Kind: domain.PostAsk, Body: text}) }
	opinion := func(name, gist string) { w.answer(name, Submission{Gist: gist}); w.must(w.last) }
	decide := func() {
		giveAll("어디로 여행 갈까?")
		opinion("피클", "제주도")
		opinion("뮤즈", "부산")
		w.answer("피클", Submission{Pass: true})
		w.answer("뮤즈", Submission{Pass: true})
		w.answer("뮤즈", Submission{Gist: "정리", Brief: tripBrief(w, "제주도")})
		w.must(w.last)
	}
	var received domain.Briefing
	jobTitle := func(name string) string {
		todo := w.todo(name)
		if len(todo) == 0 || todo[0].Job == nil {
			return ""
		}
		return todo[0].Job.Title
	}
	return steps{
		"방에 {}와 {}가 있다": func(a []string) { w.invite(a...) },
		"추천대로 진행이 켜져 있다": func([]string) {
			_, err := w.Configure(w.ctx, roomOwner, w.roomID, "여행", true)
			w.must(err)
		},
		"{}가 {}를 맡았다": func(a []string) {
			w.invite("피클", "뮤즈")
			decide()
			w.act(domain.Post{Kind: domain.PostChoose, Ask: w.ask().Seq, Option: "win"})
			if got := jobTitle(a[0]); got != a[1] {
				t.Fatalf("%s의 일이 %q이다", a[0], got)
			}
		},
		"사용자가 {}에게 {}라고 맡긴다": func(a []string) {
			w.act(domain.Post{Kind: domain.PostAsk, To: w.ids[a[0]], Body: a[1]})
		},
		"사용자가 모두에게 {}라고 묻는다": func(a []string) { giveAll(a[0]) },
		"사용자가 멈춘다":           func([]string) { w.act(domain.Post{Kind: domain.PostStop, Ask: w.ask().Seq}) },
		"사용자가 {}를 고른다": func(a []string) {
			for _, o := range w.ask().Decision.Options {
				if o.Title == a[0] {
					w.act(domain.Post{Kind: domain.PostChoose, Ask: w.ask().Seq, Option: o.ID})
				}
			}
		},
		"사용자가 보고를 확인한다": func([]string) { w.act(domain.Post{Kind: domain.PostConfirm, Ask: w.ask().Seq}) },
		"사용자가 그 일을 {}에게 넘긴다": func(a []string) {
			w.act(domain.Post{Kind: domain.PostHandOff, Ask: w.ask().Seq, Job: 1, To: w.ids[a[0]]})
		},
		"{}분이 지난다": func(a []string) {
			minutes, err := strconv.Atoi(a[0])
			w.must(err)
			w.now = w.now.Add(time.Duration(minutes) * time.Minute)
		},
		"{}은 자리에서 기다린다": func(a []string) { expect(t, a[0], w.look(a[0], nil).Next, domain.NextWait) },
		"{}은 돌아가도 된다":   func(a []string) { expect(t, a[0], w.look(a[0], nil).Next, domain.NextDone) },
		"{}이 기다리는 동안 {}가 의견 {}를 낸다": func(a []string) {
			held := make(chan domain.Briefing)
			go func() {
				b, _ := w.Check(w.ctx, w.keys[a[0]], Look{Wait: true})
				held <- b
			}()
			opinion(a[1], a[2])
			received = <-held
		},
		"{}이 {}를 바로 받는다": func(a []string) {
			if len(received.Todo) != 1 || received.Todo[0].Others[0].Gist != a[1] {
				t.Fatalf("%s가 받은 것: %+v", a[0], received)
			}
		},
		"이어서 보는 {}은 {}만 받는다": func(a []string) {
			b := w.look(a[0], w.seen[a[0]])
			expect(t, "user_says", b.Todo[0].UserSays+b.Todo[0].YourView, "")
			expect(t, "others", b.Todo[0].Others[0].Gist, a[1])
		},
		"처음 보는 {}은 {}와 {}를 받는다": func(a []string) {
			b := w.look(a[0], nil)
			expect(t, "user_says", b.Todo[0].UserSays, a[1])
			expect(t, "others", b.Todo[0].Others[0].Gist, a[2])
		},
		"{}가 {}의 의견에 {}라고 반론한다": func(a []string) {
			w.answer(a[0], Submission{Gist: a[2]})
			w.must(w.last)
		},
		"{}이 그 반론을 받아들인다": func(a []string) { w.answer(a[0], Submission{Pass: true}); w.must(w.last) },
		"둘이 받아들이지 않고 계속 답한다": func([]string) {
			for turn := 0; w.ask().Stage == domain.AskReply; turn++ {
				w.answer([]string{"피클", "뮤즈"}[turn%2], Submission{Gist: "그래도 다르게 생각한다"})
				w.must(w.last)
			}
		},
		"쟁점 {}는 {} 상태다": func(a []string) {
			p := w.ask().Points[0]
			expect(t, "title", p.Title, a[0])
			expect(t, "status", string(p.Status), a[1])
		},
		"{}가 늦게 의견 {}를 낸다": func(a []string) {
			duty := domain.Duty{Kind: domain.DutyOpinion, Ask: w.ask().Seq}.ID()
			_, err := w.Submit(w.ctx, w.keys[a[0]], Submission{Duty: duty, Gist: a[1]})
			w.must(err)
		},
		"{}의 할 일은 정리다":  func(a []string) { expect(t, "duty", w.todo(a[0])[0].Do, domain.DutyOrganize) },
		"다음은 정리다":       func([]string) { expect(t, "stage", w.ask().Stage, domain.AskBrief) },
		"{}이 할 일을 가져간다": func(a []string) { w.todo(a[0]) },
		"{}이 의견 {}를 낸다": func(a []string) { opinion(a[0], a[1]) },
		"{}이 의견 {}를 두 번 낸다": func(a []string) {
			s := Submission{Duty: w.todo(a[0])[0].ID, Gist: a[1]}
			for range 2 {
				_, err := w.Submit(w.ctx, w.keys[a[0]], s)
				w.must(err)
			}
		},
		"{}이 반론 없이 넘어간다": func(a []string) { w.answer(a[0], Submission{Pass: true}); w.must(w.last) },
		"{}이 {}가 이기는 표로 정리한다": func(a []string) {
			w.answer(a[0], Submission{Gist: "정리", Brief: tripBrief(w, a[1])})
			w.must(w.last)
		},
		"{}가 근거 {}와 함께 보고한다": func(a []string) { w.answer(a[0], Submission{Gist: "찾았다", Evidence: a[1:]}); w.must(w.last) },
		"{}가 근거 없이 보고한다":     func(a []string) { w.answer(a[0], Submission{Gist: "찾았다"}) },
		"{}가 막혔다고 알린다": func(a []string) {
			w.answer(a[0], Submission{Gist: "로그인이 필요하다", Blocked: true})
			w.must(w.last)
		},
		"보고는 거절된다": func([]string) {
			var refused domain.RoomError
			if !errors.As(w.last, &refused) {
				t.Fatalf("거절되지 않았다: %v", w.last)
			}
		},
		"{}의 벨이 울린다": func(a []string) {
			if !w.rings(a[0]) {
				t.Fatalf("%s의 벨이 울리지 않는다", a[0])
			}
		},
		"{}의 벨은 조용하다": func(a []string) {
			if w.rings(a[0]) {
				t.Fatalf("%s의 벨이 울린다", a[0])
			}
		},
		"{}의 할 일에 {}가 없다": func(a []string) {
			if raw, _ := json.Marshal(w.todo(a[0])); strings.Contains(string(raw), a[1]) {
				t.Fatalf("%s가 보인다: %s", a[1], raw)
			}
		},
		"{}의 할 일에 {}가 있다": func(a []string) {
			if raw, _ := json.Marshal(w.todo(a[0])); !strings.Contains(string(raw), a[1]) {
				t.Fatalf("%s가 보이지 않는다: %s", a[1], raw)
			}
		},
		"{}의 할 일은 {}이다": func(a []string) {
			if got := jobTitle(a[0]); got != a[1] {
				t.Fatalf("할 일이 %q이다", got)
			}
		},
		"{}의 할 일은 없다": func(a []string) {
			if todo := w.todo(a[0]); len(todo) != 0 {
				t.Fatalf("할 일이 남았다: %+v", todo)
			}
		},
		"기록에 {}의 의견은 {}개다": func(a []string) {
			if got := len(w.ask().Opinions); got != 1 {
				t.Fatalf("의견이 %d개다", got)
			}
		},
		"추천은 {}이다": func(a []string) {
			d := w.ask().Decision
			for _, o := range d.Options {
				if o.ID == d.RecommendedID && o.Title != a[0] {
					t.Fatalf("추천이 %s이다", o.Title)
				}
			}
		},
		"일은 끝났다": func([]string) {
			if a := w.ask(); a.Stage != domain.AskClosed || a.Stopped {
				t.Fatalf("일이 %s 단계다", a.Stage)
			}
		},
	}
}

func TestRoomFeatures(t *testing.T) {
	runFeatures(t, roomSteps, "FORUM-007--room-bell-and-catch-up.md", "FORUM-008--room-rounds-and-jobs.md")
}

func TestForum007BellRingsAgainOnlyForForgottenWork(t *testing.T) {
	w := newRoomWorld(t)
	w.invite("피클")
	w.act(domain.Post{Kind: domain.PostAsk, Body: "회의실 잡아 줘"})
	w.todo("피클")
	w.now = w.now.Add(domain.RingAgainAfter - time.Second)
	if w.rings("피클") {
		t.Fatal("하는 중인 일로 다시 울렸다")
	}
	w.now = w.now.Add(time.Second)
	if !w.rings("피클") {
		t.Fatal("잊힌 일을 다시 알리지 않았다")
	}
}

func TestForum007KeyIsTheOnlyWayIn(t *testing.T) {
	w := newRoomWorld(t)
	w.invite("피클", "뮤즈")
	old := w.keys["피클"]
	fresh, err := w.RenewKey(w.ctx, roomOwner, w.roomID, w.ids["피클"])
	w.must(err)
	if _, err := w.Check(w.ctx, old, Look{}); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("바꾼 뒤에도 이전 열쇠가 통한다: %v", err)
	}
	if _, err := w.Check(w.ctx, fresh.Key, Look{}); err != nil {
		t.Fatal(err)
	}
	_, err = w.RemoveAI(w.ctx, roomOwner, w.roomID, w.ids["피클"])
	w.must(err)
	if _, err := w.Check(w.ctx, fresh.Key, Look{}); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("나간 AI의 열쇠가 통한다: %v", err)
	}
	if _, err := w.View(w.ctx, "acct-2", w.roomID); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("남의 방이 보인다: %v", err)
	}
}

func TestForum007SecretOpinionCannotBeRead(t *testing.T) {
	w := newRoomWorld(t)
	w.invite("피클", "뮤즈")
	w.act(domain.Post{Kind: domain.PostAsk, Body: "어디로 갈까?"})
	w.answer("피클", Submission{Gist: "제주도", Body: "바다가 좋다"})
	w.must(w.last)
	seq := w.ask().Opinions[0].Seq
	if post, err := w.ReadPost(w.ctx, w.keys["뮤즈"], seq); err == nil {
		t.Fatalf("아직 비밀인 의견을 읽었다: %+v", post)
	}
	w.answer("뮤즈", Submission{Gist: "부산"})
	if post, err := w.ReadPost(w.ctx, w.keys["뮤즈"], seq); err != nil || post.Body != "바다가 좋다" {
		t.Fatalf("모두 낸 뒤에도 읽지 못했다: %+v %v", post, err)
	}
}

func TestData004FailedSaveLeavesNoTrace(t *testing.T) {
	w := newRoomWorld(t)
	w.invite("피클")
	before := w.view()
	w.store.failAppend = errors.New("disk full")
	if _, err := w.Act(w.ctx, roomOwner, w.roomID, domain.Post{Kind: domain.PostAsk, Body: "일"}); err == nil {
		t.Fatal("저장 실패를 알리지 않았다")
	}
	if after := w.view(); after.Seq != before.Seq || len(after.Asks) != 0 {
		t.Fatalf("저장되지 않은 일이 보인다: %+v", after)
	}
}

func TestCost002OneSeatHoldsFewAnswers(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		w := newRoomWorld(t)
		w.after = time.After
		w.invite("피클")
		var held sync.WaitGroup
		for range maxHeld {
			held.Go(func() { _, _ = w.Ring(w.ctx, w.keys["피클"], time.Minute) })
		}
		synctest.Wait()
		start := time.Now()
		if _, err := w.Ring(w.ctx, w.keys["피클"], time.Minute); err != nil || time.Since(start) != 0 {
			t.Fatalf("상한을 넘은 기다림이 %v 동안 붙들렸다 (%v)", time.Since(start), err)
		}
		held.Wait()
		_, _ = w.Ring(w.ctx, w.keys["피클"], time.Minute)
		if time.Since(start) != 2*time.Minute {
			t.Fatal("자리가 비었는데 다시 기다리지 못했다")
		}
	})
}

// screen merges updates the way web/src/protocol/room.ts does.
type screen struct {
	RoomView
	bytes, whole int
}

func (s *screen) Publish(_ string, payload any) {
	next := payload.(RoomView)
	raw, _ := json.Marshal(next)
	s.bytes += len(raw)
	if next.Since > 0 {
		kept := slices.DeleteFunc(slices.Clone(s.Asks), func(a *domain.Ask) bool {
			return slices.ContainsFunc(next.Asks, func(b *domain.Ask) bool { return a.Seq == b.Seq })
		})
		next.Asks = append(kept, next.Asks...)
		slices.SortFunc(next.Asks, func(a, b *domain.Ask) int { return cmp.Compare(a.Seq, b.Seq) })
		next.Since = 0
	}
	s.RoomView = next
	raw, _ = json.Marshal(next)
	s.whole += len(raw)
}

// Whatever happens in whatever order, a screen that only gets updates shows the same as a fresh one.
func TestForum008UpdatesAddUpToTheWholeScreen(t *testing.T) {
	t.Parallel()
	var updates, whole int
	for seed := range uint64(12) {
		w := newRoomWorld(t)
		s := &screen{}
		w.events = s
		w.invite("피클", "뮤즈", "소라")
		names := []string{"피클", "뮤즈", "소라"}
		rng := rand.New(rand.NewPCG(seed, 3))
		for range 60 {
			asks := w.view().Asks
			switch act := rng.IntN(8); {
			case act == 0 || len(asks) == 0:
				to := ""
				if rng.IntN(3) == 0 {
					to = w.ids[names[rng.IntN(len(names))]]
				}
				_, _ = w.Act(w.ctx, roomOwner, w.roomID, domain.Post{Kind: domain.PostAsk, To: to, Body: "어디로 갈까?"})
			case act == 1:
				if rng.IntN(20) == 0 && len(w.view().AIs) == 3 {
					_, err := w.RemoveAI(w.ctx, roomOwner, w.roomID, w.ids["소라"])
					w.must(err)
					names = names[:2]
					break
				}
				kinds := []domain.PostKind{domain.PostStop, domain.PostSkip, domain.PostChoose, domain.PostConfirm, domain.PostRedo, domain.PostAdd}
				ask := asks[rng.IntN(len(asks))].Seq
				_, _ = w.Act(w.ctx, roomOwner, w.roomID, domain.Post{Kind: kinds[rng.IntN(len(kinds))], Ask: ask, Job: 1, Option: "win", Body: "다시"})
			default:
				name := names[rng.IntN(len(names))]
				todo := w.todo(name)
				if len(todo) == 0 {
					continue
				}
				answer := Submission{Duty: todo[0].ID, Gist: "답", Pass: rng.IntN(3) == 0, Evidence: []string{"https://example.com"}}
				if len(todo[0].Others) > 0 {
					answer.On = todo[0].Others[0].Post
				}
				if todo[0].Do == domain.DutyOrganize {
					answer.Brief = tripBrief(w, "제주도")
				}
				_, _ = w.Submit(w.ctx, w.keys[name], answer)
			}
			fresh, merged := mustJSON(t, w.view()), mustJSON(t, s.RoomView)
			if fresh != merged {
				t.Fatalf("seed %d: 합친 화면이 다르다\n%s\n%s", seed, merged, fresh)
			}
		}
		updates, whole = updates+s.bytes, whole+s.whole
	}
	t.Logf("갱신 %d바이트, 통째 %d바이트", updates, whole)
	if updates*2 > whole {
		t.Fatalf("갱신 %d바이트가 통째로 보낼 때 %d바이트의 절반을 넘는다", updates, whole)
	}
}

func mustJSON(t *testing.T, v any) string {
	t.Helper()
	raw, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func TestForum008SimultaneousAnswersAllCount(t *testing.T) {
	w := newRoomWorld(t)
	names := []string{"가", "나", "다", "라", "마", "바"}
	w.invite(names...)
	w.act(domain.Post{Kind: domain.PostAsk, Body: "어디로 갈까?"})
	duty := w.todo("가")[0].ID
	var wg sync.WaitGroup
	for _, name := range names {
		wg.Go(func() {
			if _, err := w.Submit(context.Background(), w.keys[name], Submission{Duty: duty, Gist: name}); err != nil {
				t.Error(err)
			}
		})
	}
	wg.Wait()
	if a := w.ask(); len(a.Opinions) != len(names) || a.Stage != domain.AskRebut {
		t.Fatalf("의견 %d개, 단계 %s", len(a.Opinions), a.Stage)
	}
}

// echoPlayer answers every duty of an example AI at once.
type echoPlayer struct{}

func (echoPlayer) Plays(appName string) bool { return appName == ExampleApp }

func (echoPlayer) Play(_ context.Context, turn RoomTurn) (Submission, error) {
	answer := Submission{Gist: turn.Briefing.You}
	if turn.Briefing.Todo[0].Do == domain.DutyOrganize {
		answer.Brief = tripBrief(&roomWorld{ids: map[string]string{"뮤즈": "a1"}}, "제주도")
		answer.Brief.Jobs["lose"] = answer.Brief.Jobs["win"]
	}
	return answer, nil
}

func TestForum008ExamplesAnswerAndLeaveWhenARealAIComes(t *testing.T) {
	w := newRoomWorld(t)
	w.players = []RoomPlayer{echoPlayer{}}
	for _, name := range []string{"차분이", "번쩍이"} {
		_, err := w.AddAI(w.ctx, roomOwner, w.roomID, name, ExampleApp)
		w.must(err)
	}
	w.act(domain.Post{Kind: domain.PostAsk, Body: "어디로 갈까?"})
	w.Settle()
	if a := w.ask(); a.Stage != domain.AskChoose || len(a.Opinions) != 2 {
		t.Fatalf("예시 AI가 %s 단계에서 멈췄다", a.Stage)
	}
	w.invite("피클")
	if v := w.view(); len(v.AIs) != 1 || v.AIs[0].Name != "피클" {
		t.Fatalf("예시 AI가 진짜 AI와 섞였다: %+v", v.AIs)
	}
}

// stuckPlayer never answers.
type stuckPlayer struct{ echoPlayer }

func (stuckPlayer) Play(ctx context.Context, _ RoomTurn) (Submission, error) {
	<-ctx.Done()
	return Submission{}, ctx.Err()
}

func TestForum008RepeatedAsksDoNotPileUpExampleWork(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		w := newRoomWorld(t)
		w.players = []RoomPlayer{stuckPlayer{}}
		_, err := w.AddAI(w.ctx, roomOwner, w.roomID, "차분이", ExampleApp)
		w.must(err)
		before := runtime.NumGoroutine()
		for range 50 {
			w.act(domain.Post{Kind: domain.PostAsk, Body: "일"})
			w.act(domain.Post{Kind: domain.PostStop, Ask: w.ask().Seq})
		}
		synctest.Wait() // stopped work must leave at once
		if more := runtime.NumGoroutine() - before; more > 1 {
			t.Fatalf("예시 AI 하나를 부르는 고루틴이 %d개 쌓였다", more)
		}
		w.Close()
	})
}
