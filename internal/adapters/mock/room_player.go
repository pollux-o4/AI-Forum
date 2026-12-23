package mock

import (
	"cmp"
	"context"

	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

// RoomPlayer plays the example AIs of a room with fixed lines, so a visitor can watch a whole round
// before connecting an AI. Nothing it says pretends to be real work (ADR-0017).
type RoomPlayer struct{}

var _ app.RoomPlayer = RoomPlayer{}

// exampleViews give each example AI its own angle, by the name the screen gives it.
var exampleViews = map[string]string{
	"번쩍이": "한 번에 끝내는 쪽이 낫습니다. 오늘 안에 됩니다.",
}

const exampleView = "작게 시작하는 쪽이 안전합니다. 되돌리기 쉽습니다."

// Play implements app.RoomPlayer.
func (RoomPlayer) Play(ctx context.Context, b domain.Briefing) (app.Submission, error) {
	if err := ctx.Err(); err != nil {
		return app.Submission{}, err
	}
	task := b.Todo[0]
	switch task.Do {
	case domain.DutyOpinion:
		return app.Submission{Gist: cmp.Or(exampleViews[b.You], exampleView)}, nil
	case domain.DutyRebut:
		return app.Submission{Pass: true}, nil
	case domain.DutyOrganize:
		return app.Submission{Gist: "두 의견을 표로 견주었습니다.", Brief: exampleBrief(task.AIs)}, nil
	default:
		return app.Submission{
			Gist:     "예시로 끝냈습니다. 내 AI를 부르면 실제로 하고 결과를 가져옵니다.",
			Evidence: []string{"예시 결과"},
		}, nil
	}
}

func exampleBrief(ais []domain.RoomAI) *domain.Brief {
	option := func(id, title, summary string, safe, fast int) domain.Option {
		return domain.Option{ID: id, Title: title, Summary: summary, Scores: []domain.OptionScore{
			{CriterionID: "safe", Score: safe}, {CriterionID: "fast", Score: fast},
		}}
	}
	jobs := make([]domain.JobPlan, 0, 2)
	for i, title := range []string{"필요한 것 알아보기", "일정에 넣기"} {
		if i < len(ais) {
			jobs = append(jobs, domain.JobPlan{To: ais[i].ID, Title: title, DoneWhen: "확인할 수 있는 링크나 화면이 있다"})
		}
	}
	return &domain.Brief{
		DecisionDraft: domain.DecisionDraft{
			Criteria: []domain.Criterion{{ID: "safe", Name: "되돌리기 쉬움", Weight: 3}, {ID: "fast", Name: "빠르기", Weight: 2}},
			Options: []domain.Option{
				option("small", "작게 시작하기", "한 번 해 보고 넓힙니다.", 5, 3),
				option("now", "한 번에 끝내기", "오늘 안에 모두 끝냅니다.", 2, 5),
			},
		},
		Jobs: map[string][]domain.JobPlan{"small": jobs, "now": jobs},
	}
}
