package app

import (
	"ai-forum/internal/domain"
	"context"
	"encoding/json"
	"errors"
	"runtime"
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
		"40분이 지난다":      func([]string) { w.now = w.now.Add(domain.StageWait) },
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
	if _, err := w.Check(w.ctx, old); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("바꾼 뒤에도 이전 열쇠가 통한다: %v", err)
	}
	if _, err := w.Check(w.ctx, fresh.Key); err != nil {
		t.Fatal(err)
	}
	_, err = w.RemoveAI(w.ctx, roomOwner, w.roomID, w.ids["피클"])
	w.must(err)
	if _, err := w.Check(w.ctx, fresh.Key); !errors.Is(err, domain.ErrNotFound) {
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

func TestForum007WaitingBellWakesOnWork(t *testing.T) {
	w := newRoomWorld(t)
	w.invite("피클")
	rang := make(chan bool)
	go func() { rings, _ := w.Ring(w.ctx, w.keys["피클"], time.Minute); rang <- rings }()
	w.act(domain.Post{Kind: domain.PostAsk, Body: "일"})
	if !<-rang {
		t.Fatal("일이 생겼는데 기다리던 벨이 울리지 않았다")
	}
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

func (echoPlayer) Play(_ context.Context, b domain.Briefing) (Submission, error) {
	return Submission{Gist: b.You}, nil
}

func TestForum008ExamplesAnswerAndLeaveWhenARealAIComes(t *testing.T) {
	w := newRoomWorld(t)
	w.player = echoPlayer{}
	for _, name := range []string{"차분이", "번쩍이"} {
		_, err := w.AddAI(w.ctx, roomOwner, w.roomID, name, ExampleApp)
		w.must(err)
	}
	w.act(domain.Post{Kind: domain.PostAsk, Body: "어디로 갈까?"})
	w.Close()
	if a := w.ask(); a.Stage != domain.AskBrief || len(a.Opinions) != 2 {
		t.Fatalf("예시 AI가 %s 단계에서 멈췄다", a.Stage)
	}
	w.invite("피클")
	if v := w.view(); len(v.AIs) != 1 || v.AIs[0].Name != "피클" || v.Asks[0].Stage != domain.AskClosed {
		t.Fatalf("예시 AI가 진짜 AI와 섞였다: %+v", v.AIs)
	}
}

func TestForum008RepeatedAsksDoNotPileUpExampleWork(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		w := newRoomWorld(t)
		w.player, w.pace = echoPlayer{}, time.Minute
		_, err := w.AddAI(w.ctx, roomOwner, w.roomID, "차분이", ExampleApp)
		w.must(err)
		before := runtime.NumGoroutine()
		for range 50 {
			w.act(domain.Post{Kind: domain.PostAsk, Body: "일"})
			w.act(domain.Post{Kind: domain.PostStop, Ask: w.ask().Seq})
		}
		if more := runtime.NumGoroutine() - before; more > 1 {
			t.Fatalf("예시 AI 하나를 부르는 고루틴이 %d개 쌓였다", more)
		}
		w.Close()
	})
}
