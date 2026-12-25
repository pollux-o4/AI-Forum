package app

import (
	"context"
	"strconv"
	"testing"

	"ai-forum/internal/domain"
)

type fakeAudience struct{ items []domain.QaBoardItem }

func (a fakeAudience) Questions(string) []domain.QaBoardItem { return a.items }

func Test_forum_013_gherkin(t *testing.T) {
	runFeature(t, "FORUM-013--nothing-before-its-time.md", func(t *testing.T) steps {
		ctx := context.Background()
		store := newMemStore()
		driver := &recordingDriver{fn: func(domain.TurnContext) (domain.SpeechTurn, error) {
			return domain.SpeechTurn{Act: domain.ActClaim, Summary: "말", Body: "말"}, nil
		}}
		orch := NewOrchestrator(store, driver, nil, nil, WithAudience(fakeAudience{items: []domain.QaBoardItem{
			{Kind: domain.QuestionCounterOpinion, Prompt: "되돌리기 어려운 부분은 무엇일까요?", Upvotes: 5},
		}}))
		must := func(err error) {
			t.Helper()
			if err != nil {
				t.Fatal(err)
			}
		}
		snap := func() domain.SessionSnapshot {
			t.Helper()
			s, err := store.LoadSessionSnapshot(ctx, "s")
			must(err)
			return s
		}
		open := func(engine domain.Engine) {
			t.Helper()
			_, err := orch.CreateSession(ctx, CreateSessionInput{
				ID: "s", Topic: "이직할까?", Engine: engine, Participants: testParticipants(),
			})
			must(err)
		}
		// 넘기는 동안 보인 질문의 최대 개수. 언제 끝나는지는 서버의 규칙이라 여기서 따라 계산하지 않는다.
		asked := 0
		playUntil := func(reached func(domain.ForumSession) bool) {
			t.Helper()
			for s := snap(); !reached(s.Session); s = snap() {
				asked = max(asked, len(s.QaItems))
				_, err := orch.StepNext(ctx, "s")
				must(err)
			}
		}
		inQA := func(s domain.ForumSession) bool { return s.CurrentStage == domain.StageQA }
		return steps{
			"예시 포럼을 만들었다":           func([]string) { open(domain.EngineDemo) },
			"서비스의 AI가 말하는 포럼을 만들었다": func([]string) { open(domain.EngineStandard) },
			"질문 하나만 남은 질의응답 중이다": func([]string) {
				open(domain.EngineDemo)
				playUntil(inQA)
			},
			"발언은 {}개, 질문은 {}개다": func(a []string) {
				s := snap()
				expect(t, "events", strconv.Itoa(len(s.StageEvents)), a[0])
				expect(t, "questions", strconv.Itoa(len(s.QaItems)), a[1])
			},
			"질의응답이 될 때까지 진행한다": func([]string) { playUntil(inQA) },
			"끝까지 진행한다": func([]string) {
				playUntil(func(s domain.ForumSession) bool { return s.Status == domain.StatusCompleted })
			},
			"그 전까지 질문은 없었다":  func([]string) { expect(t, "asked", asked, 0) },
			"청중의 질문이 {}개 있다": func(a []string) { expect(t, "questions", strconv.Itoa(len(snap().QaItems)), a[0]) },
			"다음 발언으로 넘긴다": func([]string) {
				_, err := orch.StepNext(ctx, "s")
				must(err)
			},
			"포럼은 {} 상태다": func(a []string) { expect(t, "status", string(snap().Session.Status), a[0]) },
		}
	})
}
