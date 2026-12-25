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

// exampleRebutter disagrees once, so that a visitor sees a point being settled.
const exampleRebutter = "번쩍이"

// exampleViews give each example AI its own angle, by the name the screen gives it.
var exampleViews = map[string]string{
	exampleRebutter: "한 번에 완료하는 방식이 효율적입니다. 오늘 안에 가능합니다.",
}

const exampleView = "단계적으로 시작하는 방식이 안전합니다. 복구도 쉽습니다."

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
		if b.You == exampleRebutter && len(task.Others) > 0 {
			return app.Submission{On: task.Others[0].Post, Gist: "나눠서 하면 준비를 두 번 해야 합니다."}, nil
		}
		return app.Submission{Pass: true}, nil
	case domain.DutyReply:
		return app.Submission{Pass: true, Gist: "맞습니다. 준비는 한 번에 하고 실행만 나누겠습니다."}, nil
	case domain.DutyOrganize:
		return app.Submission{Gist: "두 의견을 표로 비교했습니다.", Brief: exampleBrief(task.AIs)}, nil
	default:
		return app.Submission{
			Gist:     "예시로 완료했습니다. 내 AI를 초대하면 실제로 수행하고 결과를 보고합니다.",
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
	for i, title := range []string{"필요 사항 조사", "일정 등록"} {
		if i < len(ais) {
			jobs = append(jobs, domain.JobPlan{To: ais[i].ID, Title: title, DoneWhen: "확인할 수 있는 링크나 화면이 있다"})
		}
	}
	return &domain.Brief{
		DecisionDraft: domain.DecisionDraft{
			Criteria: []domain.Criterion{{ID: "safe", Name: "복구 용이성", Weight: 3}, {ID: "fast", Name: "속도", Weight: 2}},
			Options: []domain.Option{
				option("small", "단계적 시작", "일부만 시도한 뒤 확대합니다.", 5, 3),
				option("now", "일괄 완료", "오늘 안에 모두 완료합니다.", 2, 5),
			},
		},
		Jobs: map[string][]domain.JobPlan{"small": jobs, "now": jobs},
	}
}
