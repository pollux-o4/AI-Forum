package mcp

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"ai-forum/internal/domain"
)

// callOutput is what a tool returns on success: text for the model and structured data for clients that read it.
type callOutput struct {
	text       string
	structured any
}

type toolFunc func(ctx context.Context, rooms Rooms, raw json.RawMessage) (callOutput, error)

type toolSpec struct {
	def       toolDef
	run       toolFunc
	needsRoom bool
}

const (
	expertsDefault  = 4
	expertsMin      = domain.MinOptions
	expertsMax      = 6
	topicMaxRunes   = 500
	expertStepsText = "전문가 답은 서로 보이지 않게 각각 따로 만든다. 하위 에이전트를 쓸 수 있으면 전문가마다 따로 호출하고, 없으면 한 전문가의 답을 끝낸 뒤에만 다음 전문가를 다룬다."
)

// availableTools lists the tools this server offers. Guest tools exist only when rooms are configured.
func availableTools(withRooms bool) []toolSpec {
	all := append(expertTools(), roomTools()...)
	out := all[:0:0]
	for _, t := range all {
		if withRooms || !t.needsRoom {
			out = append(out, t)
		}
	}
	return out
}

func expertTools() []toolSpec {
	return []toolSpec{
		{
			def: toolDef{
				Name: "convene_experts",
				Description: "사용자가 무엇을 고르거나 비교해 달라고 하면 가장 먼저 호출한다. 주제를 관점이 다른 전문가 " +
					"2~6명으로 나누고 진행 절차(steps)를 준다. steps를 순서대로 따르고, 최종 추천은 직접 고르지 말고 " +
					"compare_options에 넘긴다. 숫자나 출처를 지어내지 않는다.",
				InputSchema: schemaObject([]string{"topic"}, map[string]any{
					"topic": map[string]any{"type": "string", "minLength": 1, "maxLength": topicMaxRunes, "description": "결정할 주제 한 문장"},
					"experts": map[string]any{
						"type": "integer", "minimum": expertsMin, "maximum": expertsMax, "default": expertsDefault,
						"description": "관점 수. 생략하면 4",
					},
				}),
			},
			run: convene,
		},
		{
			def: toolDef{
				Name: "compare_options",
				Description: "convene_experts 절차를 마친 뒤 한 번 호출한다. 대안, 기준(weight는 양수 상대 중요도), 점수(1~5, 모든 기준에서 " +
					"높을수록 좋음)를 주면 서버가 가중 점수로 추천안과 뒤집히는 조건을 계산한다. text는 마크다운 표이니 그대로 사용자에게 보여 준다. " +
					"입력이 잘못되면 isError로 고칠 점을 알려 준다. 고쳐서 다시 호출한다.",
				InputSchema: schemaObject([]string{"topic", "criteria", "options"}, map[string]any{
					"topic": map[string]any{"type": "string", "minLength": 1, "maxLength": topicMaxRunes},
					"criteria": map[string]any{
						"type": "array", "minItems": domain.MinCriteria, "maxItems": domain.MaxCriteria,
						"items": schemaObject([]string{"id", "name", "weight"}, map[string]any{
							"id":     map[string]any{"type": "string", "description": "짧은 영문 또는 숫자 id"},
							"name":   map[string]any{"type": "string"},
							"weight": map[string]any{"type": "number", "exclusiveMinimum": 0, "description": "상대 중요도. 합으로 나눠 비율을 쓴다"},
						}),
					},
					"options": map[string]any{
						"type": "array", "minItems": domain.MinOptions, "maxItems": domain.MaxOptions,
						"items": schemaObject([]string{"id", "title", "scores"}, map[string]any{
							"id":      map[string]any{"type": "string"},
							"title":   map[string]any{"type": "string"},
							"summary": map[string]any{"type": "string"},
							"scores": map[string]any{
								"type": "array", "description": "모든 기준에 정확히 한 번씩",
								"items": schemaObject([]string{"criterion_id", "score"}, map[string]any{
									"criterion_id": map[string]any{"type": "string"},
									"score":        map[string]any{"type": "integer", "minimum": domain.MinScore, "maximum": domain.MaxScore},
									"reason":       map[string]any{"type": "string", "description": "점수의 근거 한 줄"},
								}),
							},
						}),
					},
					"views": map[string]any{
						"type": "array", "description": "전문가별 핵심 주장",
						"items": schemaObject([]string{"lens", "summary"}, map[string]any{
							"lens":    map[string]any{"type": "string"},
							"summary": map[string]any{"type": "string"},
						}),
					},
					"caveats": map[string]any{"type": "array", "items": map[string]any{"type": "string"}, "description": "확인 필요 사항"},
				}),
			},
			run: compare,
		},
	}
}

func convene(_ context.Context, _ Rooms, raw json.RawMessage) (callOutput, error) {
	args, err := decodeArgs[struct {
		Topic   string `json:"topic"`
		Experts *int   `json:"experts"`
	}](raw)
	if err != nil {
		return callOutput{}, err
	}
	topic := strings.TrimSpace(args.Topic)
	if topic == "" || utf8.RuneCountInString(topic) > topicMaxRunes {
		return callOutput{}, fmt.Errorf("topic은 1자 이상 %d자 이하여야 합니다", topicMaxRunes)
	}
	n := expertsDefault
	if args.Experts != nil {
		n = *args.Experts
	}
	if n < expertsMin || n > expertsMax {
		return callOutput{}, fmt.Errorf("experts는 %d~%d 사이여야 합니다", expertsMin, expertsMax)
	}
	experts := domain.Experts(n)
	steps := []string{
		"1. 각 전문가 관점으로 대안 2~6개를 떠올린다. " + expertStepsText,
		"2. 모든 답을 모아 대안(id, title, summary) 2~6개로 정리한다.",
		"3. 판단 기준 3~5개(id, name, weight)를 정한다. weight는 양수 상대 중요도다.",
		"4. 기준마다 대안에 1~5점을 준다. 모든 기준에서 5가 더 좋다는 뜻이다. 비용과 위험은 적을수록 높은 점수를 준다.",
		"5. 점수마다 한 줄 이유를 적는다. 근거 없는 숫자나 출처는 만들지 않는다.",
		"6. compare_options를 호출해 topic, criteria, options, views(전문가 주장 요약), caveats(확인할 점)를 넘긴다. 추천안을 직접 고르지 않는다.",
	}
	return jsonOutput(struct {
		Topic   string          `json:"topic"`
		Experts []domain.Expert `json:"experts"`
		Steps   []string        `json:"steps"`
	}{topic, experts, steps})
}

func compare(_ context.Context, _ Rooms, raw json.RawMessage) (callOutput, error) {
	args, err := decodeArgs[struct {
		Topic string `json:"topic"`
		domain.DecisionDraft
	}](raw)
	if err != nil {
		return callOutput{}, err
	}
	decision, err := domain.Decide(args.Topic, args.DecisionDraft)
	if err != nil {
		return callOutput{}, err
	}
	return callOutput{text: decision.ToMarkdown(), structured: decision}, nil
}

func decodeArgs[A any](raw json.RawMessage) (A, error) {
	var args A
	if len(raw) == 0 { // a tool without required arguments may be called with none
		return args, nil
	}
	if err := json.Unmarshal(raw, &args); err != nil {
		return args, fmt.Errorf("인자를 읽지 못했습니다: %w", err)
	}
	return args, nil
}

func jsonOutput(v any) (callOutput, error) {
	encoded, err := json.Marshal(v)
	if err != nil {
		return callOutput{}, errors.New("결과를 만들지 못했습니다")
	}
	return callOutput{text: string(encoded), structured: v}, nil
}

func schemaObject(required []string, props map[string]any) map[string]any {
	return map[string]any{
		"type":                 "object",
		"properties":           props,
		"required":             required,
		"additionalProperties": false,
	}
}
