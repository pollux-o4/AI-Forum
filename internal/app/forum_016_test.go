package app

import (
	"context"
	"errors"
	"testing"
	"time"

	"ai-forum/internal/domain"
)

// 검증: FORUM-016.

// readyApp marks the AI the server can wake. Its answers come from the scenario, not from a model.
const readyApp = "ready"

type readyPlayer struct {
	answers chan func(RoomTurn) (Submission, error)
}

func (readyPlayer) Plays(app string) bool { return app == readyApp }

func (p readyPlayer) Play(ctx context.Context, turn RoomTurn) (Submission, error) {
	select {
	case answer := <-p.answers:
		return answer(turn)
	case <-ctx.Done():
		return Submission{}, ctx.Err()
	}
}

func absentSteps(t *testing.T) steps {
	w := newRoomWorld(t)
	player := readyPlayer{answers: make(chan func(RoomTurn) (Submission, error))}
	w.players = append(w.players, player)
	t.Cleanup(w.Close)
	after := func() []domain.Voice {
		var out []domain.Voice
		for _, v := range w.ask().Opinions {
			if v.After && !v.Pass {
				out = append(out, v)
			}
		}
		return out
	}
	return steps{
		"방에 바로 답하는 {}와 자리에 없는 {}이 있다": func(a []string) {
			seat, err := w.AddAI(w.ctx, roomOwner, w.roomID, a[0], readyApp)
			w.must(err)
			w.ids[a[0]] = seat.AI.ID
			w.invite(a[1])
			w.todo(a[1]) // 연결은 되어 있다
		},
		"사용자가 모두에게 {}라고 묻는다": func(a []string) { w.act(domain.Post{Kind: domain.PostAsk, Body: a[0]}) },
		"{}가 추천안을 낸다": func(a []string) {
			player.answers <- func(RoomTurn) (Submission, error) { return Submission{Gist: "제주도"}, nil }
			player.answers <- func(RoomTurn) (Submission, error) {
				brief := tripBrief(w, "제주도")
				brief.Jobs = nil
				return Submission{Gist: "정리", Brief: brief}, nil
			}
			w.Settle()
		},
		"사용자가 다시 정리하게 한다": func([]string) { w.act(domain.Post{Kind: domain.PostRetry, Ask: w.ask().Seq}) },
		"{}는 {}를 보고 추천안을 다시 낸다": func(a []string) {
			var told []domain.Line
			player.answers <- func(turn RoomTurn) (Submission, error) {
				told = turn.Briefing.Todo[0].Others
				brief := tripBrief(w, "부산")
				brief.Jobs = nil
				return Submission{Gist: "정리", Brief: brief}, nil
			}
			w.Settle()
			expect(t, "본 의견", told[0].Gist, a[1])
		},
		"{}가 답하지 못한다": func([]string) {
			player.answers <- func(RoomTurn) (Submission, error) { return Submission{}, errors.New("로그인이 풀렸다") }
			w.Settle()
			expect(t, "멈춤", w.ask().Stuck, true)
		},
		"사용자가 고를 차례다":        func([]string) { expect(t, "stage", w.ask().Stage, domain.AskChoose) },
		"{}은 나중에 의견을 낼 수 있다": func(a []string) { expect(t, "later", w.ask().Later[0], w.ids[a[0]]) },
		"{}은 추천안 {}를 검토한다": func(a []string) {
			task := w.todo(a[0])[0]
			expect(t, "duty", task.Do, domain.DutyReview)
			expect(t, "추천안", task.Brief, a[1])
			expect(t, "다른 의견", len(task.Others), 1)
		},
		"{}이 {}라고 덧붙인다":     func(a []string) { w.answer(a[0], Submission{Gist: a[1]}); w.must(w.last) },
		"{}이 덧붙일 것 없이 넘어간다": func(a []string) { w.answer(a[0], Submission{Pass: true}); w.must(w.last) },
		"{}이 의견 {}를 낸다":     func(a []string) { w.answer(a[0], Submission{Gist: a[1]}); w.must(w.last) },
		"추천안 뒤에 온 의견은 {}이다": func(a []string) { expect(t, "의견", after()[0].Gist, a[0]) },
		"추천안 뒤에 온 의견은 없다":   func([]string) { expect(t, "의견 수", len(after()), 0) },
		"{}의 할 일은 없다":       func(a []string) { expect(t, "할 일", len(w.todo(a[0])), 0) },
		"{}의 할 일은 정리다":      func(a []string) { expect(t, "duty", w.todo(a[0])[0].Do, domain.DutyOrganize) },
		"{}이 {}분마다 확인하러 온다": func(a []string) {
			for range 3 {
				w.now = w.now.Add(30 * time.Minute)
				w.todo(a[0])
			}
		},
		"화면은 {}이 {}분마다 온다고 안다": func(a []string) {
			for _, ai := range w.view().AIs {
				if ai.Name == a[0] {
					expect(t, "간격(초)", ai.Every, 30*60)
				}
			}
		},
	}
}

func Test_forum_016_gherkin(t *testing.T) {
	runFeatures(t, absentSteps, "FORUM-016--absent-ais.md")
}

func Test_forum_016_rhythm_ignores_one_run_and_long_breaks(t *testing.T) {
	var ai domain.Companion
	at := time.Date(2026, 12, 27, 9, 0, 0, 0, time.UTC)
	for _, step := range []struct {
		gap   time.Duration
		every int
	}{{0, 0}, {time.Minute, 0}, {30 * time.Minute, 1800}, {2 * time.Minute, 1800}, {50 * time.Hour, 1800}, {time.Hour, 2700}} {
		at = at.Add(step.gap)
		ai.Visited(at)
		expect(t, step.gap.String(), ai.Every, step.every)
	}
}
