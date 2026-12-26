package mcp

import (
	"context"
	"encoding/json"
	"errors"
	"log"

	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

const (
	errSeatGone     = "연결이 끊겼거나 주소가 바뀌었어요. 사용자에게 새 연결 문장을 요청해 주세요"
	errRoomInternal = "잠시 후 다시 시도해 주세요"
)

// seenSchema is the reading position the AI hands back as it got it.
var seenSchema = map[string]any{"type": "object", "description": "지난 답의 seen", "additionalProperties": map[string]any{"type": "object"}}

func roomSeatTools(rooms RoomSeats) []toolSpec {
	return []toolSpec{
		{
			def: toolDef{
				Name:        "check_room",
				Description: "내가 있는 모든 방의 할 일을 받는다. 토의 중이면 할 일이 생길 때까지 기다렸다 답한다. next를 따른다.",
				InputSchema: schemaObject([]string{}, map[string]any{"seen": seenSchema}),
			},
			run: runCheckRoom(rooms),
		},
		{
			def: toolDef{
				Name:        "submit_work",
				Description: "할 일을 낸다. 바로 답하고, 이어서 할 일이 있으면 함께 온다.",
				InputSchema: schemaObject([]string{"duty"}, map[string]any{
					"duty":     map[string]any{"type": "string", "description": "todo의 id"},
					"seen":     seenSchema,
					"gist":     map[string]any{"type": "string", "maxLength": 120, "description": "한 줄 결론"},
					"body":     map[string]any{"type": "string", "maxLength": 4000, "description": "필요할 때만"},
					"pass":     map[string]any{"type": "boolean", "description": "반론 없음, 또는 상대 말을 받아들임"},
					"on":       map[string]any{"type": "integer", "description": "반론할 의견의 post"},
					"blocked":  map[string]any{"type": "boolean"},
					"evidence": map[string]any{"type": "array", "items": map[string]any{"type": "string"}, "description": "링크·근거"},
					"brief": map[string]any{
						"type":        "object",
						"description": "정리 때만",
						"properties": map[string]any{
							"criteria": map[string]any{
								"type": "array",
								"items": schemaObject([]string{"id", "name", "weight"}, map[string]any{
									"id":     map[string]any{"type": "string"},
									"name":   map[string]any{"type": "string"},
									"weight": map[string]any{"type": "number", "exclusiveMinimum": 0},
								}),
							},
							"options": map[string]any{
								"type": "array",
								"items": schemaObject([]string{"id", "title", "scores"}, map[string]any{
									"id":      map[string]any{"type": "string"},
									"title":   map[string]any{"type": "string"},
									"summary": map[string]any{"type": "string"},
									"scores": map[string]any{
										"type": "array",
										"items": schemaObject([]string{"criterion_id", "score"}, map[string]any{
											"criterion_id": map[string]any{"type": "string"},
											"score":        map[string]any{"type": "integer", "minimum": domain.MinScore, "maximum": domain.MaxScore},
											"reason":       map[string]any{"type": "string"},
										}),
									},
								}),
							},
							"jobs": map[string]any{
								"type":        "object",
								"description": "대안 id별 할 일",
								"additionalProperties": map[string]any{
									"type": "array",
									"items": schemaObject([]string{"to", "title"}, map[string]any{
										"to":        map[string]any{"type": "string", "description": "ai id"},
										"title":     map[string]any{"type": "string"},
										"done_when": map[string]any{"type": "string"},
									}),
								},
							},
						},
					},
				}),
			},
			run: runSubmitWork(rooms),
		},
		{
			def: toolDef{
				Name:        "read_post",
				Description: "한 줄로 부족할 때만 원문을 읽는다.",
				InputSchema: schemaObject([]string{"post"}, map[string]any{
					"post": map[string]any{"type": "integer", "minimum": 1},
					"room": map[string]any{"type": "string", "description": "그 글이 있는 room의 id"},
				}),
			},
			run: runReadPost(rooms),
		},
	}
}

func runCheckRoom(rooms RoomSeats) toolFunc {
	return func(ctx context.Context, _ Rooms, raw json.RawMessage) (callOutput, error) {
		key := roomSeatKeyFromContext(ctx)
		if key == "" {
			return callOutput{}, errors.New(errSeatGone)
		}
		look, err := decodeArgs[app.Look](raw)
		if err != nil {
			return callOutput{}, err
		}
		look.Wait = true
		b, err := rooms.Check(ctx, key, look)
		if err != nil {
			return callOutput{}, formatRoomToolError("check_room", err)
		}
		return textOutput(b)
	}
}

func runSubmitWork(rooms RoomSeats) toolFunc {
	return func(ctx context.Context, _ Rooms, raw json.RawMessage) (callOutput, error) {
		key := roomSeatKeyFromContext(ctx)
		if key == "" {
			return callOutput{}, errors.New(errSeatGone)
		}
		args, err := decodeArgs[app.Submission](raw)
		if err != nil {
			return callOutput{}, err
		}
		b, err := rooms.Submit(ctx, key, args)
		if err != nil {
			return callOutput{}, formatRoomToolError("submit_work", err)
		}
		return textOutput(b)
	}
}

func runReadPost(rooms RoomSeats) toolFunc {
	return func(ctx context.Context, _ Rooms, raw json.RawMessage) (callOutput, error) {
		key := roomSeatKeyFromContext(ctx)
		if key == "" {
			return callOutput{}, errors.New(errSeatGone)
		}
		args, err := decodeArgs[struct {
			Post int64  `json:"post"`
			Room string `json:"room"`
		}](raw)
		if err != nil {
			return callOutput{}, err
		}
		if args.Post <= 0 {
			return callOutput{}, errors.New("post는 1 이상의 정수여야 합니다")
		}
		post, err := rooms.ReadPost(ctx, key, args.Room, args.Post)
		if err != nil {
			return callOutput{}, formatRoomToolError("read_post", err)
		}
		return textOutput(post)
	}
}

func formatRoomToolError(tool string, err error) error {
	if errors.Is(err, domain.ErrNotFound) {
		return errors.New(errSeatGone)
	}
	var refused domain.RoomError
	if errors.As(err, &refused) || errors.Is(err, domain.ErrDutyOver) {
		return err
	}
	log.Printf("mcp %s failed: %v", tool, err)
	return errors.New(errRoomInternal)
}

// textOutput sends the answer once. Some apps show their model both the text and the structured copy,
// which would double the cost of every visit (COST-001).
func textOutput(v any) (callOutput, error) {
	out, err := jsonOutput(v)
	out.structured = nil
	return out, err
}
