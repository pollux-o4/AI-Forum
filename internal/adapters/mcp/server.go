package mcp

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"

	"ai-forum/internal/domain"
)

const (
	// DefaultProtocolVersion is the MCP protocol version advertised by Server.
	DefaultProtocolVersion = "2025-03-26"
	// DefaultServerName identifies this MCP server in initialize responses.
	DefaultServerName = "ai-forum-mcp"
	// DefaultServerVersion identifies the server build version in initialize responses.
	DefaultServerVersion = "1.0.0"

	// JSON-RPC 2.0 standard error codes.
	ErrCodeParseError     = -32700
	ErrCodeInvalidRequest = -32600
	ErrCodeMethodNotFound = -32601
	ErrCodeInvalidParams  = -32602
	ErrCodeInternalError  = -32603

	// Application-specific error code for rate limiting (ADR-0001, COST-001).
	ErrCodeRateLimited = -32005

	resourceURIPrefix = "forum://sessions/"
	resourceURISuffix = "/snapshot"
)

// ForumFacade is the narrow port required by the MCP server adapter.
type ForumFacade interface {
	JoinForum(ctx context.Context, sessionID string, participant domain.Participant) (domain.SessionSnapshot, error)
	GetStageContext(ctx context.Context, sessionID, participantID string) (domain.SessionSnapshot, error)
	SubmitSpeech(ctx context.Context, sessionID string, event domain.StageEvent) (domain.SessionSnapshot, error)
	SubmitIssueSummary(ctx context.Context, summary domain.IssueSummary) error
	ListQaBoard(ctx context.Context, sessionID string) ([]domain.QaBoardItem, error)
	AnswerQaItem(ctx context.Context, sessionID, qaItemID string, answer domain.HigherOrderAnswer) (domain.QaBoardItem, error)
}

// RateLimiter enforces a token-bucket limit on incoming MCP tool calls.
type RateLimiter struct {
	mu     sync.Mutex
	burst  float64
	tokens float64
	rate   float64 // tokens per second
	last   time.Time
	now    func() time.Time
}

// NewRateLimiter creates a token-bucket RateLimiter.
// If ratePerSecond <= 0 or burst <= 0, the limiter allows all requests.
func NewRateLimiter(ratePerSecond float64, burst int) *RateLimiter {
	now := time.Now
	b := float64(burst)
	return &RateLimiter{
		burst:  b,
		tokens: b,
		rate:   ratePerSecond,
		last:   now(),
		now:    now,
	}
}

// Allow consumes one token or returns *domain.RateLimitError with RetryAfter.
func (rl *RateLimiter) Allow() error {
	if rl == nil || rl.rate <= 0 || rl.burst <= 0 {
		return nil
	}
	rl.mu.Lock()
	defer rl.mu.Unlock()

	now := rl.now()
	elapsed := now.Sub(rl.last).Seconds()
	if elapsed > 0 {
		rl.tokens += elapsed * rl.rate
		if rl.tokens > rl.burst {
			rl.tokens = rl.burst
		}
		rl.last = now
	}
	if rl.tokens >= 1 {
		rl.tokens--
		return nil
	}
	deficit := 1 - rl.tokens
	retryAfter := time.Duration(deficit / rl.rate * float64(time.Second))
	if retryAfter <= 0 {
		retryAfter = time.Millisecond
	}
	return &domain.RateLimitError{
		RetryAfter: retryAfter,
		Message:    "mcp tool call rate limit exceeded",
	}
}

// Option configures a Server.
type Option func(*Server)

// WithProtocolVersion overrides the advertised MCP protocol version.
func WithProtocolVersion(v string) Option {
	return func(s *Server) {
		if strings.TrimSpace(v) != "" {
			s.protocolVersion = strings.TrimSpace(v)
		}
	}
}

// WithServerInfo overrides the server name and version reported during initialize.
func WithServerInfo(name, version string) Option {
	return func(s *Server) {
		if strings.TrimSpace(name) != "" {
			s.name = strings.TrimSpace(name)
		}
		if strings.TrimSpace(version) != "" {
			s.version = strings.TrimSpace(version)
		}
	}
}

// WithRateLimiter attaches a RateLimiter checked on tools/call invocations.
func WithRateLimiter(rl *RateLimiter) Option {
	return func(s *Server) {
		s.limiter = rl
	}
}

// Server exposes AI-Forum domain operations over MCP (Streamable HTTP and stdio).
type Server struct {
	facade          ForumFacade
	limiter         *RateLimiter
	protocolVersion string
	name            string
	version         string
	tools           []toolDef
}

// NewServer constructs an MCP Server backed by facade.
func NewServer(facade ForumFacade, opts ...Option) *Server {
	s := &Server{
		facade:          facade,
		protocolVersion: DefaultProtocolVersion,
		name:            DefaultServerName,
		version:         DefaultServerVersion,
		tools:           defaultTools(),
	}
	for _, opt := range opts {
		if opt != nil {
			opt(s)
		}
	}
	return s
}

type rpcRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

type rpcResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Result  any             `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
	Data    any    `json:"data,omitempty"`
}

type toolDef struct {
	Name        string         `json:"name"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema"`
}

type toolCallParams struct {
	Name      string          `json:"name"`
	Arguments json.RawMessage `json:"arguments"`
}

type toolCallResult struct {
	Content []contentItem `json:"content"`
	IsError bool          `json:"isError,omitempty"`
}

type contentItem struct {
	Type string `json:"type"`
	Text string `json:"text"`
}

type resourceDef struct {
	URI         string `json:"uri"`
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
	MimeType    string `json:"mimeType,omitempty"`
}

type resourceReadParams struct {
	URI string `json:"uri"`
}

type resourceContent struct {
	URI      string `json:"uri"`
	MimeType string `json:"mimeType,omitempty"`
	Text     string `json:"text"`
}

// ServeHTTP implements Streamable HTTP transport for MCP.
// GET returns readiness metadata; POST processes a single JSON-RPC 2.0 request.
func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		names := make([]string, 0, len(s.tools))
		for _, t := range s.tools {
			names = append(names, t.Name)
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"status":          "ready",
			"name":            s.name,
			"version":         s.version,
			"protocolVersion": s.protocolVersion,
			"tools":           names,
		})
	case http.MethodPost:
		defer r.Body.Close()
		body, err := io.ReadAll(io.LimitReader(r.Body, 4<<20))
		if err != nil {
			writeJSON(w, http.StatusBadRequest, errorResponse(nil, ErrCodeParseError, "failed to read request body", nil))
			return
		}
		resp, notify := s.handleRawMessage(r.Context(), body)
		if notify {
			w.WriteHeader(http.StatusAccepted)
			return
		}
		writeJSON(w, http.StatusOK, resp)
	default:
		w.Header().Set("Allow", "GET, POST")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	}
}

// ServeStdio processes newline-delimited JSON-RPC 2.0 messages from r and writes responses to w.
// It returns nil on clean EOF or context cancellation.
func (s *Server) ServeStdio(ctx context.Context, r io.Reader, w io.Writer) error {
	scanner := bufio.NewScanner(r)
	scanner.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
	var writeMu sync.Mutex

	for scanner.Scan() {
		if ctx.Err() != nil {
			return nil
		}
		line := bytes.TrimSpace(scanner.Bytes())
		if len(line) == 0 {
			continue
		}
		resp, notify := s.handleRawMessage(ctx, line)
		if notify {
			continue
		}
		encoded, err := json.Marshal(resp)
		if err != nil {
			return fmt.Errorf("marshal rpc response: %w", err)
		}
		writeMu.Lock()
		_, err = fmt.Fprintf(w, "%s\n", encoded)
		writeMu.Unlock()
		if err != nil {
			return fmt.Errorf("write rpc response: %w", err)
		}
	}
	if err := scanner.Err(); err != nil && !errors.Is(err, io.EOF) && ctx.Err() == nil {
		return err
	}
	return nil
}

func (s *Server) handleRawMessage(ctx context.Context, raw []byte) (rpcResponse, bool) {
	var req rpcRequest
	if err := json.Unmarshal(raw, &req); err != nil {
		return errorResponse(nil, ErrCodeParseError, "invalid JSON", err.Error()), false
	}
	if req.JSONRPC != "2.0" || strings.TrimSpace(req.Method) == "" {
		return errorResponse(req.ID, ErrCodeInvalidRequest, "invalid JSON-RPC 2.0 request", nil), false
	}
	isNotification := len(bytes.TrimSpace(req.ID)) == 0
	if req.Method == "notifications/initialized" {
		return rpcResponse{}, true
	}
	resp := s.dispatch(ctx, req)
	if isNotification {
		return rpcResponse{}, true
	}
	return resp, false
}

func (s *Server) dispatch(ctx context.Context, req rpcRequest) rpcResponse {
	switch req.Method {
	case "initialize":
		return okResponse(req.ID, map[string]any{
			"protocolVersion": s.protocolVersion,
			"capabilities": map[string]any{
				"tools":     map[string]any{"listChanged": false},
				"resources": map[string]any{"listChanged": false},
			},
			"serverInfo": map[string]any{
				"name":    s.name,
				"version": s.version,
			},
		})
	case "ping":
		return okResponse(req.ID, map[string]any{})
	case "tools/list":
		return okResponse(req.ID, map[string]any{"tools": s.tools})
	case "tools/call":
		return s.handleToolCall(ctx, req.ID, req.Params)
	case "resources/list":
		return okResponse(req.ID, map[string]any{
			"resources": []resourceDef{
				{
					URI:         resourceURIPrefix + "{session_id}" + resourceURISuffix,
					Name:        "Forum Session Snapshot",
					Description: "Full DATA-001 session snapshot for a given session_id.",
					MimeType:    "application/json",
				},
			},
		})
	case "resources/read":
		return s.handleResourceRead(ctx, req.ID, req.Params)
	default:
		return errorResponse(req.ID, ErrCodeMethodNotFound, "method not found: "+req.Method, nil)
	}
}

func (s *Server) handleToolCall(ctx context.Context, id json.RawMessage, rawParams json.RawMessage) rpcResponse {
	if s.facade == nil {
		return errorResponse(id, ErrCodeInternalError, "forum facade is not configured", nil)
	}
	if err := s.limiter.Allow(); err != nil {
		return mapDomainError(id, err)
	}

	var params toolCallParams
	if err := json.Unmarshal(rawParams, &params); err != nil {
		return errorResponse(id, ErrCodeInvalidParams, "invalid tools/call params", err.Error())
	}

	toolName := domain.McpToolName(params.Name)
	if err := toolName.Validate(); err != nil {
		return errorResponse(id, ErrCodeInvalidParams, err.Error(), nil)
	}

	var (
		payload any
		err     error
	)

	switch toolName {
	case domain.McpToolJoinForum:
		var args struct {
			SessionID   string             `json:"session_id"`
			Participant domain.Participant `json:"participant"`
		}
		if uErr := json.Unmarshal(params.Arguments, &args); uErr != nil {
			return errorResponse(id, ErrCodeInvalidParams, "invalid join_forum arguments", uErr.Error())
		}
		if strings.TrimSpace(args.SessionID) == "" {
			return errorResponse(id, ErrCodeInvalidParams, "join_forum requires session_id", nil)
		}
		payload, err = s.facade.JoinForum(ctx, args.SessionID, args.Participant)

	case domain.McpToolGetStageContext:
		var args struct {
			SessionID     string `json:"session_id"`
			ParticipantID string `json:"participant_id"`
		}
		if uErr := json.Unmarshal(params.Arguments, &args); uErr != nil {
			return errorResponse(id, ErrCodeInvalidParams, "invalid get_stage_context arguments", uErr.Error())
		}
		if strings.TrimSpace(args.SessionID) == "" || strings.TrimSpace(args.ParticipantID) == "" {
			return errorResponse(id, ErrCodeInvalidParams, "get_stage_context requires session_id and participant_id", nil)
		}
		payload, err = s.facade.GetStageContext(ctx, args.SessionID, args.ParticipantID)

	case domain.McpToolSubmitSpeech:
		var args struct {
			SessionID string            `json:"session_id"`
			Event     domain.StageEvent `json:"event"`
		}
		if uErr := json.Unmarshal(params.Arguments, &args); uErr != nil {
			return errorResponse(id, ErrCodeInvalidParams, "invalid submit_speech arguments", uErr.Error())
		}
		if strings.TrimSpace(args.SessionID) == "" {
			return errorResponse(id, ErrCodeInvalidParams, "submit_speech requires session_id", nil)
		}
		payload, err = s.facade.SubmitSpeech(ctx, args.SessionID, args.Event)

	case domain.McpToolSubmitIssueSummary:
		var args struct {
			Summary domain.IssueSummary `json:"summary"`
		}
		if uErr := json.Unmarshal(params.Arguments, &args); uErr != nil {
			return errorResponse(id, ErrCodeInvalidParams, "invalid submit_issue_summary arguments", uErr.Error())
		}
		if err = s.facade.SubmitIssueSummary(ctx, args.Summary); err == nil {
			payload = map[string]any{"status": "accepted", "id": args.Summary.ID}
		}

	case domain.McpToolListQaBoard:
		var args struct {
			SessionID string `json:"session_id"`
		}
		if uErr := json.Unmarshal(params.Arguments, &args); uErr != nil {
			return errorResponse(id, ErrCodeInvalidParams, "invalid list_qa_board arguments", uErr.Error())
		}
		if strings.TrimSpace(args.SessionID) == "" {
			return errorResponse(id, ErrCodeInvalidParams, "list_qa_board requires session_id", nil)
		}
		payload, err = s.facade.ListQaBoard(ctx, args.SessionID)

	case domain.McpToolAnswerQaItem:
		var args struct {
			SessionID string                   `json:"session_id"`
			QaItemID  string                   `json:"qa_item_id"`
			Answer    domain.HigherOrderAnswer `json:"answer"`
		}
		if uErr := json.Unmarshal(params.Arguments, &args); uErr != nil {
			return errorResponse(id, ErrCodeInvalidParams, "invalid answer_qa_item arguments", uErr.Error())
		}
		if strings.TrimSpace(args.SessionID) == "" || strings.TrimSpace(args.QaItemID) == "" {
			return errorResponse(id, ErrCodeInvalidParams, "answer_qa_item requires session_id and qa_item_id", nil)
		}
		payload, err = s.facade.AnswerQaItem(ctx, args.SessionID, args.QaItemID, args.Answer)
	}

	if err != nil {
		return mapDomainError(id, err)
	}

	encoded, mErr := json.Marshal(payload)
	if mErr != nil {
		return errorResponse(id, ErrCodeInternalError, "failed to marshal tool result", mErr.Error())
	}
	return okResponse(id, toolCallResult{
		Content: []contentItem{{Type: "text", Text: string(encoded)}},
	})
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
		"contents": []resourceContent{
			{
				URI:      params.URI,
				MimeType: "application/json",
				Text:     string(encoded),
			},
		},
	})
}

func parseSnapshotURI(uri string) (string, bool) {
	if !strings.HasPrefix(uri, resourceURIPrefix) || !strings.HasSuffix(uri, resourceURISuffix) {
		return "", false
	}
	sessionID := strings.TrimPrefix(uri, resourceURIPrefix)
	sessionID = strings.TrimSuffix(sessionID, resourceURISuffix)
	sessionID = strings.TrimSpace(sessionID)
	if sessionID == "" || strings.Contains(sessionID, "/") {
		return "", false
	}
	return sessionID, true
}

func mapDomainError(id json.RawMessage, err error) rpcResponse {
	var rlErr *domain.RateLimitError
	if errors.As(err, &rlErr) {
		return errorResponse(id, ErrCodeRateLimited, rlErr.Error(), map[string]any{
			"retry_after_ms": rlErr.RetryAfter.Milliseconds(),
		})
	}
	return errorResponse(id, ErrCodeInternalError, err.Error(), nil)
}

func okResponse(id json.RawMessage, result any) rpcResponse {
	if len(bytes.TrimSpace(id)) == 0 {
		id = json.RawMessage("null")
	}
	return rpcResponse{
		JSONRPC: "2.0",
		ID:      id,
		Result:  result,
	}
}

func errorResponse(id json.RawMessage, code int, message string, data any) rpcResponse {
	if len(bytes.TrimSpace(id)) == 0 {
		id = json.RawMessage("null")
	}
	return rpcResponse{
		JSONRPC: "2.0",
		ID:      id,
		Error: &rpcError{
			Code:    code,
			Message: message,
			Data:    data,
		},
	}
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func defaultTools() []toolDef {
	return []toolDef{
		{
			Name:        string(domain.McpToolJoinForum),
			Description: "Register a participant agent in a forum session and return the updated snapshot.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []string{"session_id", "participant"},
				"properties": map[string]any{
					"session_id":  map[string]any{"type": "string"},
					"participant": map[string]any{"type": "object"},
				},
			},
		},
		{
			Name:        string(domain.McpToolGetStageContext),
			Description: "Retrieve the current stage context and snapshot for a participant.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []string{"session_id", "participant_id"},
				"properties": map[string]any{
					"session_id":     map[string]any{"type": "string"},
					"participant_id": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        string(domain.McpToolSubmitSpeech),
			Description: "Append a StageEvent speech turn to a forum session.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []string{"session_id", "event"},
				"properties": map[string]any{
					"session_id": map[string]any{"type": "string"},
					"event":      map[string]any{"type": "object"},
				},
			},
		},
		{
			Name:        string(domain.McpToolSubmitIssueSummary),
			Description: "Submit a compressed IssueSummary handoff for a presentation.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []string{"summary"},
				"properties": map[string]any{
					"summary": map[string]any{"type": "object"},
				},
			},
		},
		{
			Name:        string(domain.McpToolListQaBoard),
			Description: "List prioritized Q&A board items for a forum session.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []string{"session_id"},
				"properties": map[string]any{
					"session_id": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        string(domain.McpToolAnswerQaItem),
			Description: "Attach a HigherOrderAnswer to a Q&A board item.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []string{"session_id", "qa_item_id", "answer"},
				"properties": map[string]any{
					"session_id": map[string]any{"type": "string"},
					"qa_item_id": map[string]any{"type": "string"},
					"answer":     map[string]any{"type": "object"},
				},
			},
		},
	}
}
