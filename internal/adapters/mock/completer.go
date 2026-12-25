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
	{"작게 해 보고 넓히기", "일부만 먼저 해 보고, 괜찮으면 넓힙니다."},
	{"한 번에 바꾸기", "마음먹은 김에 전부 바꿉니다."},
	{"지금처럼 지내기", "그대로 두고 조금 더 지켜봅니다."},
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
			{ID: reverse, Name: "되돌리기 쉬움", Weight: 2},
			{ID: speed, Name: "빠르기", Weight: 2},
		},
		Options: []domain.Option{
			{
				ID:      "small-first",
				Title:   ways[0].title,
				Summary: ways[0].summary,
				Scores: score(4, 4, 5, 3, [4]string{
					"확인하고 나아가므로 큰 변화는 조금 늦게 온다",
					"처음에 드는 돈과 힘이 적다",
					"마음이 바뀌어도 쉽게 돌아올 수 있다",
					"단계를 나누어 시간이 더 걸린다",
				}),
			},
			{
				ID:      "big-bang",
				Title:   ways[1].title,
				Summary: ways[1].summary,
				Scores: score(5, 2, 1, 4, [4]string{
					"달라지는 것이 가장 크다",
					"돈과 힘이 한꺼번에 든다",
					"아니다 싶어도 되돌리기 어렵다",
					"한 번에 끝나 결과가 빨리 보인다",
				}),
			},
			{
				ID:      "keep-current",
				Title:   ways[2].title,
				Summary: ways[2].summary,
				Scores: score(2, 5, 4, 5, [4]string{
					"아쉬운 점이 그대로 남는다",
					"새로 드는 돈이 거의 없다",
					"되돌릴 일은 없지만 기회가 지나갈 수 있다",
					"따로 준비할 것이 없다",
				}),
			},
		},
		Caveats: []string{
			"예시 대본으로 만든 결과입니다. 실제 분석이 아닙니다.",
			"내 사정에 맞는 금액과 조건은 직접 확인해 주세요.",
		},
	}
}
