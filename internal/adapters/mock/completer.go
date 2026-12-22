package mock

import (
	"context"
	"encoding/json"

	"ai-forum/internal/domain"
)

// Completer is the scripted stand-in for the hosted models of the demo engine. It answers only the
// closing comparison of a forum, with the same fixed table every time, so the demo always ends with
// a computed decision and no model is paid for (ADR-0015).
type Completer struct{}

var _ domain.Completer = Completer{}

// Complete implements domain.Completer.
func (Completer) Complete(ctx context.Context, _ domain.Prompt) (domain.Completion, error) {
	if err := ctx.Err(); err != nil {
		return domain.Completion{}, err
	}
	raw, err := json.Marshal(demoDraft())
	if err != nil {
		return domain.Completion{}, err
	}
	return domain.Completion{JSON: raw}, nil
}

// demoDraft is a table with no dominated winner: the recommended option is best on effect and
// reversibility but not on cost or speed, and a heavier weight on effect or cost flips the result.
func demoDraft() domain.DecisionDraft {
	const (
		effect  = "effect"
		cost    = "cost"
		reverse = "reversible"
		speed   = "speed"
	)
	score := func(e, c, r, s int, reasons [4]string) []domain.OptionScore {
		return []domain.OptionScore{
			{CriterionID: effect, Score: e, Reason: reasons[0]},
			{CriterionID: cost, Score: c, Reason: reasons[1]},
			{CriterionID: reverse, Score: r, Reason: reasons[2]},
			{CriterionID: speed, Score: s, Reason: reasons[3]},
		}
	}
	return domain.DecisionDraft{
		Criteria: []domain.Criterion{
			{ID: effect, Name: "효과", Weight: 3},
			{ID: cost, Name: "비용", Weight: 2},
			{ID: reverse, Name: "되돌리기 쉬움", Weight: 2},
			{ID: speed, Name: "실행 속도", Weight: 2},
		},
		Options: []domain.Option{
			{
				ID:      "small-first",
				Title:   "작게 시험하고 넓히기",
				Summary: "일부에서 먼저 해 보고 결과가 좋으면 범위를 넓힌다.",
				Scores: score(4, 4, 5, 3, [4]string{
					"효과를 확인한 뒤 넓히므로 큰 효과는 늦게 나온다",
					"처음 드는 돈과 사람이 적다",
					"문제가 생겨도 시험 범위만 되돌리면 된다",
					"시험과 확대 단계를 거쳐 시간이 걸린다",
				}),
			},
			{
				ID:      "big-bang",
				Title:   "한 번에 바꾸기",
				Summary: "전체를 한꺼번에 바꾸고 바로 적용한다.",
				Scores: score(5, 2, 1, 4, [4]string{
					"전체를 바꾸므로 효과가 가장 크게 날 수 있다",
					"전환과 교육 비용이 한꺼번에 든다",
					"실패하면 전체를 다시 되돌려야 한다",
					"한 번에 끝나 결과가 빨리 보인다",
				}),
			},
			{
				ID:      "keep-current",
				Title:   "지금 방식 유지하기",
				Summary: "지금 하는 방식을 그대로 두고 문제만 관찰한다.",
				Scores: score(2, 5, 4, 5, [4]string{
					"문제의 원인을 그대로 둔다",
					"새로 드는 비용이 거의 없다",
					"바꾸지 않아 되돌릴 일은 없지만 문제가 쌓이면 되돌리기 어렵다",
					"지금 하던 대로 바로 진행한다",
				}),
			},
		},
		Caveats: []string{
			"예시 대본으로 만든 결과입니다. 실제 분석이 아닙니다.",
			"실제 현장의 비용과 효과 수치는 확인하지 않았습니다.",
		},
	}
}
