package app

import (
	"context"
	"encoding/json"
	"strconv"
	"strings"
	"testing"
	"time"

	"ai-forum/internal/domain"
)

// 검증: FORUM-017.

// turnAI answers for the AIs of a PC with what the scenario says, one turn at a time.
type turnAI struct{ turns chan turnOf }

type turnOf struct {
	prompt domain.Prompt
	answer chan<- any // an error, or what the model says
}

func (turnAI) Apps() []LocalApp      { return []LocalApp{{ID: "pc", Name: "코덱스", Ready: true}} }
func (turnAI) Check(context.Context) {}

func (p turnAI) Ask(ctx context.Context, _ string, prompt domain.Prompt) (domain.Completion, error) {
	answer := make(chan any, 1)
	select {
	case p.turns <- turnOf{prompt, answer}:
	case <-ctx.Done():
		return domain.Completion{}, ctx.Err()
	}
	said := <-answer
	if err, failed := said.(error); failed {
		return domain.Completion{}, err
	}
	raw, err := json.Marshal(said)
	return domain.Completion{JSON: raw}, err
}

func leadSteps(t *testing.T) steps {
	w := newRoomWorld(t)
	ai := turnAI{turns: make(chan turnOf)}
	mates := LocalRoommates{AIs: ai, Now: time.Now}
	w.players, w.mates = append(w.players, mates), &mates
	t.Cleanup(w.Close)
	host := func(int) {
		seat, err := w.AddAI(w.ctx, roomOwner, w.roomID, "코덱스", "pc")
		w.must(err)
		w.ids[seat.AI.Name] = seat.AI.ID
	}
	next := func(who string) turnOf {
		turn := <-ai.turns
		if !strings.Contains(turn.prompt.System, "이름: "+who+".") {
			t.Fatalf("%s의 차례가 아니다: %s", who, turn.prompt.System)
		}
		return turn
	}
	settled := func(done func(*domain.Ask) bool) *domain.Ask {
		for range 2000 { // the answer is taken by another goroutine
			if a := w.ask(); done(a) {
				return a
			}
			time.Sleep(time.Millisecond)
		}
		t.Fatalf("그대로다: %+v", w.ask())
		return nil
	}
	answer := func(a []string) {
		next(a[0]).answer <- map[string]any{"gist": a[1], "body": a[1] + " 본문", "jobs": []any{}, "discuss": false}
		settled(func(a *domain.Ask) bool { return a.Stage != domain.AskLead })
	}
	share := func(who string, plans ...domain.JobPlan) {
		next(who).answer <- map[string]any{"gist": "나눠서 할게요", "jobs": plans}
	}
	plan := func(title, who string) domain.JobPlan {
		return domain.JobPlan{To: w.ids[who], Title: title, DoneWhen: "있다"}
	}
	var combining turnOf
	return steps{
		"PC에 {}가 준비된 방이다": func([]string) { host(0) },
		"PC에 {}가 둘 있는 방이다": func([]string) {
			host(0)
			host(1)
		},
		"PC에 {}가 있지만 방에는 자리에 없는 {}뿐이다": func(a []string) {
			w.invite(a[1])
			w.todo(a[1])
		},
		"사용자가 {}라고 말한다": func(a []string) { w.act(domain.Post{Kind: domain.PostAsk, Body: a[0]}) },
		"사용자가 {}를 불러 {}라고 말한다": func(a []string) {
			w.act(domain.Post{Kind: domain.PostAsk, Body: "@" + a[0] + " " + a[1], To: w.ids[a[0]]})
		},
		"{}가 {}라고 답한다": answer,
		"{}가 {}라고 되묻는다": func(a []string) {
			next(a[0]).answer <- map[string]any{"gist": a[1], "body": a[1] + " 본문", "blocked": true}
			settled(func(a *domain.Ask) bool { return a.Jobs[0].Status == domain.JobBlocked })
		},
		"대화는 {}로 끝났다": func(a []string) {
			ask := settled(func(a *domain.Ask) bool { return a.Stage == domain.AskClosed })
			expect(t, "답", ask.Jobs[len(ask.Jobs)-1].Gist, a[0])
		},
		"{}가 들어와 말을 받았다": func(a []string) {
			ask, view := w.ask(), w.view()
			w.ids[a[0]] = ask.Lead
			expect(t, "받은 AI", view.Names[ask.Lead], a[0])
			expect(t, "단계", ask.Stage, domain.AskLead)
		},
		"{}가 {}는 자기가, {}는 {}가 하도록 나눈다": func(a []string) {
			share(a[0], plan(a[1], a[0]), plan(a[2], a[3]))
			settled(func(a *domain.Ask) bool { return a.Stage == domain.AskWork })
		},
		"{}의 몫을 빼고 나누면 거절된다": func(a []string) {
			ask := w.ask()
			share("꼼꼼한 코덱스", domain.JobPlan{To: ask.Lead, Title: "혼자", DoneWhen: "있다"})
			expect(t, "단계", w.ask().Stage, domain.AskLead)
			w.ids["꼼꼼한 코덱스"] = ask.Lead
		},
		"나눈 일이 모두 끝난다": func([]string) {
			for _, j := range w.ask().Jobs {
				if name := w.view().Names[j.To]; name != "피클" {
					turn := <-ai.turns
					turn.answer <- map[string]any{"gist": "몫의 결과", "files": []domain.File{{Name: "몫.md", Content: "내용"}}}
				}
			}
		},
		"{}는 결과 {}개를 받아 하나로 합친다": func(a []string) {
			combining = next(a[0])
			expect(t, "결과 수", strconv.Itoa(strings.Count(combining.prompt.User, `"content":"내용"`)), a[1])
			combining.answer <- map[string]any{"gist": "합친 결과", "files": []domain.File{{Name: "계획.md", Content: "내용"}}}
		},
		"{}의 결과가 먼저 보인다": func(a []string) {
			ask := settled(func(a *domain.Ask) bool { return a.Jobs[0].Status == domain.JobDone })
			expect(t, "제목", ask.Jobs[0].Title, a[0])
			expect(t, "합치는 일 없이", len(ask.Jobs), 2)
		},
		"{}의 할 일은 {}이고, 먼저 끝난 {}의 결과를 안다": func(a []string) {
			job := w.todo(a[0])[0].Job
			expect(t, "할 일", job.Title, a[1])
			expect(t, "먼저 끝난 일", job.With[0].Title, a[2])
			post, err := w.ReadPost(w.ctx, w.keys[a[0]], "", job.With[0].Post)
			w.must(err)
			expect(t, "결과 파일", len(post.Files), 1)
		},
		"{}가 의논을 연다": func(a []string) {
			next(a[0]).answer <- map[string]any{"gist": "의논해 볼게요", "discuss": true}
		},
		"모두에게 의견을 묻는다": func([]string) {
			ask := settled(func(a *domain.Ask) bool { return a.Stage == domain.AskOpinion })
			expect(t, "참여", len(ask.Crew), 2)
		},
		"받은 AI는 앞의 답 {}를 안다": func(a []string) {
			turn := <-ai.turns
			if !strings.Contains(turn.prompt.User, a[0]+" 본문") {
				t.Fatalf("앞의 답을 모른다: %s", turn.prompt.User)
			}
			turn.answer <- map[string]any{"gist": "네"}
		},
		"받은 AI가 답하지 못한다": func([]string) { (<-ai.turns).answer <- reasonError("로그인이 풀렸다") },
	}
}

func Test_forum_017_gherkin(t *testing.T) {
	runFeatures(t, leadSteps, "FORUM-017--somebody-answers-at-once.md")
}
