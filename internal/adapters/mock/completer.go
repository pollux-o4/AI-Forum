package mock

import (
	"context"
	"encoding/json"
	"strings"

	"ai-forum/internal/domain"
)

// Completer is the scripted stand-in for the hosted models of the demo engine. It answers only the
// closing comparison of a forum, with the same fixed scores every time, so the demo always ends with
// a computed decision and no model is paid for (ADR-0015).
type Completer struct{}

var _ domain.Completer = Completer{}

// Complete implements domain.Completer.
func (Completer) Complete(ctx context.Context, prompt domain.Prompt) (domain.Completion, error) {
	if err := ctx.Err(); err != nil {
		return domain.Completion{}, err
	}
	raw, err := json.Marshal(demoDraft(choicesFor(prompt.User)))
	if err != nil {
		return domain.Completion{}, err
	}
	return domain.Completion{JSON: raw}, nil
}

// choices are the careful, the bold and the unchanged way out of one topic, in that order.
type choices [3]struct{ title, summary string }

var anyChoices = choices{
	{"단계적 확대", "일부만 먼저 시도하고, 효과가 확인되면 확대합니다."},
	{"전면 전환", "처음부터 전체를 변경합니다."},
	{"현상 유지", "현재 상태를 유지하며 상황을 확인합니다."},
}

// choicesFor finds the curated topic the prompt is about; any other topic gets the general answers.
func choicesFor(prompt string) choices {
	for _, p := range Presets() {
		if strings.Contains(prompt, p.Topic) {
			return p.choices
		}
	}
	return anyChoices
}

// demoDraft is a table with no dominated winner: the recommended option is best on effect and
// reversibility but not on cost or speed, and a heavier weight on effect or cost flips the result.
func demoDraft(ways choices) domain.DecisionDraft {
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
			{ID: reverse, Name: "복구 용이성", Weight: 2},
			{ID: speed, Name: "속도", Weight: 2},
		},
		Options: []domain.Option{
			{
				ID:      "small-first",
				Title:   ways[0].title,
				Summary: ways[0].summary,
				Scores: score(4, 4, 5, 3, [4]string{
					"확인하며 진행하므로 큰 변화는 다소 늦다",
					"초기 비용과 부담이 적다",
					"결정을 변경해도 쉽게 복구할 수 있다",
					"단계별로 진행해 시간이 더 필요하다",
				}),
			},
			{
				ID:      "big-bang",
				Title:   ways[1].title,
				Summary: ways[1].summary,
				Scores: score(5, 2, 1, 4, [4]string{
					"변화가 가장 크다",
					"비용과 부담이 한 번에 발생한다",
					"문제가 있어도 복구하기 어렵다",
					"한 번에 완료되어 결과를 빨리 확인한다",
				}),
			},
			{
				ID:      "keep-current",
				Title:   ways[2].title,
				Summary: ways[2].summary,
				Scores: score(2, 5, 4, 5, [4]string{
					"기존 문제가 그대로 남는다",
					"추가 비용이 거의 없다",
					"복구할 일은 없지만 기회를 놓칠 수 있다",
					"별도 준비가 필요 없다",
				}),
			},
		},
		Caveats: []string{
			"예시 대본으로 작성한 결과입니다. 실제 분석이 아닙니다.",
			"실제 금액과 조건은 직접 확인해 주세요.",
		},
	}
}
