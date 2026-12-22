package mcp

import (
	"context"
	"encoding/json"
	"strings"

	"ai-forum/internal/domain"
)

const (
	resourceURIPrefix = "forum://sessions/"
	resourceURISuffix = "/snapshot"
)

type invalidParamsErr struct {
	msg  string
	data any
}

func (e invalidParamsErr) Error() string { return e.msg }

type toolSpec struct {
	def toolDef
	run func(ctx context.Context, facade ForumFacade, raw json.RawMessage) (any, error)
}

func objSchema(required []string, props map[string]string) map[string]any {
	p := make(map[string]any, len(props))
	for k, t := range props {
		p[k] = map[string]any{"type": t}
	}
	return map[string]any{
		"type":       "object",
		"required":   required,
		"properties": p,
	}
}

func decodeArgs[A any](name string, raw json.RawMessage) (A, error) {
	var args A
	if err := json.Unmarshal(raw, &args); err != nil {
		return args, invalidParamsErr{msg: "invalid " + name + " arguments", data: err.Error()}
	}
	return args, nil
}

func requireNonEmpty(msg string, vals ...string) error {
	for _, v := range vals {
		if strings.TrimSpace(v) == "" {
			return invalidParamsErr{msg: msg}
		}
	}
	return nil
}

// toolRegistry is the single source of truth for MCP tool definitions and handlers.
func toolRegistry() []toolSpec {
	return []toolSpec{
		{
			def: toolDef{
				Name:        string(domain.McpToolJoinForum),
				Description: "Register a participant agent in a forum session and return the updated snapshot.",
				InputSchema: objSchema([]string{"session_id", "participant"}, map[string]string{"session_id": "string", "participant": "object"}),
			},
			run: func(ctx context.Context, f ForumFacade, raw json.RawMessage) (any, error) {
				args, err := decodeArgs[struct {
					SessionID   string             `json:"session_id"`
					Participant domain.Participant `json:"participant"`
				}]("join_forum", raw)
				if err != nil {
					return nil, err
				}
				if err := requireNonEmpty("join_forum requires session_id", args.SessionID); err != nil {
					return nil, err
				}
				return f.JoinForum(ctx, args.SessionID, args.Participant)
			},
		},
		{
			def: toolDef{
				Name:        string(domain.McpToolGetStageContext),
				Description: "Retrieve the current stage context and snapshot for a participant.",
				InputSchema: objSchema([]string{"session_id", "participant_id"}, map[string]string{"session_id": "string", "participant_id": "string"}),
			},
			run: func(ctx context.Context, f ForumFacade, raw json.RawMessage) (any, error) {
				args, err := decodeArgs[struct {
					SessionID     string `json:"session_id"`
					ParticipantID string `json:"participant_id"`
				}]("get_stage_context", raw)
				if err != nil {
					return nil, err
				}
				if err := requireNonEmpty("get_stage_context requires session_id and participant_id", args.SessionID, args.ParticipantID); err != nil {
					return nil, err
				}
				return f.GetStageContext(ctx, args.SessionID, args.ParticipantID)
			},
		},
		{
			def: toolDef{
				Name:        string(domain.McpToolSubmitSpeech),
				Description: "Append a StageEvent speech turn to a forum session.",
				InputSchema: objSchema([]string{"session_id", "event"}, map[string]string{"session_id": "string", "event": "object"}),
			},
			run: func(ctx context.Context, f ForumFacade, raw json.RawMessage) (any, error) {
				args, err := decodeArgs[struct {
					SessionID string            `json:"session_id"`
					Event     domain.StageEvent `json:"event"`
				}]("submit_speech", raw)
				if err != nil {
					return nil, err
				}
				if err := requireNonEmpty("submit_speech requires session_id", args.SessionID); err != nil {
					return nil, err
				}
				return f.SubmitSpeech(ctx, args.SessionID, args.Event)
			},
		},
		{
			def: toolDef{
				Name:        string(domain.McpToolSubmitIssueSummary),
				Description: "Submit a compressed IssueSummary handoff for a presentation.",
				InputSchema: objSchema([]string{"summary"}, map[string]string{"summary": "object"}),
			},
			run: func(ctx context.Context, f ForumFacade, raw json.RawMessage) (any, error) {
				args, err := decodeArgs[struct {
					Summary domain.IssueSummary `json:"summary"`
				}]("submit_issue_summary", raw)
				if err != nil {
					return nil, err
				}
				if err := f.SubmitIssueSummary(ctx, args.Summary); err != nil {
					return nil, err
				}
				return map[string]any{"status": "accepted", "id": args.Summary.ID}, nil
			},
		},
		{
			def: toolDef{
				Name:        string(domain.McpToolListQaBoard),
				Description: "List prioritized Q&A board items for a forum session.",
				InputSchema: objSchema([]string{"session_id"}, map[string]string{"session_id": "string"}),
			},
			run: func(ctx context.Context, f ForumFacade, raw json.RawMessage) (any, error) {
				args, err := decodeArgs[struct {
					SessionID string `json:"session_id"`
				}]("list_qa_board", raw)
				if err != nil {
					return nil, err
				}
				if err := requireNonEmpty("list_qa_board requires session_id", args.SessionID); err != nil {
					return nil, err
				}
				return f.ListQaBoard(ctx, args.SessionID)
			},
		},
		{
			def: toolDef{
				Name:        string(domain.McpToolAnswerQaItem),
				Description: "Attach a HigherOrderAnswer to a Q&A board item.",
				InputSchema: objSchema([]string{"session_id", "qa_item_id", "answer"}, map[string]string{"session_id": "string", "qa_item_id": "string", "answer": "object"}),
			},
			run: func(ctx context.Context, f ForumFacade, raw json.RawMessage) (any, error) {
				args, err := decodeArgs[struct {
					SessionID string                   `json:"session_id"`
					QaItemID  string                   `json:"qa_item_id"`
					Answer    domain.HigherOrderAnswer `json:"answer"`
				}]("answer_qa_item", raw)
				if err != nil {
					return nil, err
				}
				if err := requireNonEmpty("answer_qa_item requires session_id and qa_item_id", args.SessionID, args.QaItemID); err != nil {
					return nil, err
				}
				return f.AnswerQaItem(ctx, args.SessionID, args.QaItemID, args.Answer)
			},
		},
	}
}

func (s *Server) handleResourceRead(ctx context.Context, id json.RawMessage, rawParams json.RawMessage) rpcResponse {
	if s.facade == nil {
		return errorResponse(id, ErrCodeInternalError, "forum facade is not configured", nil)
	}
	var params resourceReadParams
	if err := json.Unmarshal(rawParams, &params); err != nil {
		return errorResponse(id, ErrCodeInvalidParams, "invalid resources/read params", err.Error())
	}
	sessionID, ok := parseSnapshotURI(params.URI)
	if !ok {
		return errorResponse(id, ErrCodeInvalidParams, "unsupported resource URI: "+params.URI, nil)
	}
	snap, err := s.facade.GetStageContext(ctx, sessionID, "resource-reader")
	if err != nil {
		return mapDomainError(id, err)
	}
	encoded, err := json.Marshal(snap)
	if err != nil {
		return errorResponse(id, ErrCodeInternalError, "failed to marshal snapshot resource", err.Error())
	}
	return okResponse(id, map[string]any{
		"contents": []resourceContent{{URI: params.URI, MimeType: "application/json", Text: string(encoded)}},
	})
}

func parseSnapshotURI(uri string) (string, bool) {
	if !strings.HasPrefix(uri, resourceURIPrefix) || !strings.HasSuffix(uri, resourceURISuffix) {
		return "", false
	}
	sid := strings.TrimSpace(strings.TrimSuffix(strings.TrimPrefix(uri, resourceURIPrefix), resourceURISuffix))
	if sid == "" || strings.Contains(sid, "/") {
		return "", false
	}
	return sid, true
}
