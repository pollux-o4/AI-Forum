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

	"ai-forum/internal/domain"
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

// Option configures a Server.
type Option func(*Server)

// WithProtocolVersion overrides the advertised MCP protocol version.
func WithProtocolVersion(v string) Option {
	return func(s *Server) {
		if t := strings.TrimSpace(v); t != "" {
			s.protocolVersion = t
		}
	}
}

// WithServerInfo overrides the server name and version reported during initialize.
func WithServerInfo(name, version string) Option {
	return func(s *Server) {
		if t := strings.TrimSpace(name); t != "" {
			s.name = t
		}
		if t := strings.TrimSpace(version); t != "" {
			s.version = t
		}
	}
}

// WithRateLimiter attaches a RateLimiter checked on tools/call invocations.
func WithRateLimiter(rl *RateLimiter) Option {
	return func(s *Server) { s.limiter = rl }
}

// Server exposes AI-Forum domain operations over MCP (Streamable HTTP and stdio).
type Server struct {
	facade          ForumFacade
	limiter         *RateLimiter
	protocolVersion string
	name            string
	version         string
	tools           []toolDef
	toolHandlers    map[domain.McpToolName]func(context.Context, ForumFacade, json.RawMessage) (any, error)
}

// NewServer constructs an MCP Server backed by facade.
func NewServer(facade ForumFacade, opts ...Option) *Server {
	specs := toolRegistry()
	defs := make([]toolDef, 0, len(specs))
	handlers := make(map[domain.McpToolName]func(context.Context, ForumFacade, json.RawMessage) (any, error), len(specs))
	for _, sp := range specs {
		defs = append(defs, sp.def)
		handlers[domain.McpToolName(sp.def.Name)] = sp.run
	}
	s := &Server{
		facade:          facade,
		protocolVersion: DefaultProtocolVersion,
		name:            DefaultServerName,
		version:         DefaultServerVersion,
		tools:           defs,
		toolHandlers:    handlers,
	}
	for _, opt := range opts {
		if opt != nil {
			opt(s)
		}
	}
	return s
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
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1<<20))
		if err != nil {
			var maxErr *http.MaxBytesError
			if errors.As(err, &maxErr) {
				writeJSON(w, http.StatusRequestEntityTooLarge, errorResponse(nil, ErrCodeInvalidRequest, "request body too large", nil))
				return
			}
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
	if req.Method == "notifications/initialized" {
		return rpcResponse{}, true
	}
	resp := s.dispatch(ctx, req)
	if len(bytes.TrimSpace(req.ID)) == 0 {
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
			"serverInfo": map[string]any{"name": s.name, "version": s.version},
		})
	case "ping":
		return okResponse(req.ID, map[string]any{})
	case "tools/list":
		return okResponse(req.ID, map[string]any{"tools": s.tools})
	case "tools/call":
		return s.handleToolCall(ctx, req.ID, req.Params)
	case "resources/list":
		return okResponse(req.ID, map[string]any{
			"resources": []resourceDef{{
				URI:         resourceURIPrefix + "{session_id}" + resourceURISuffix,
				Name:        "Forum Session Snapshot",
				Description: "Full DATA-001 session snapshot for a given session_id.",
				MimeType:    "application/json",
			}},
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
	run, ok := s.toolHandlers[toolName]
	if !ok {
		return errorResponse(id, ErrCodeInvalidParams, "unknown tool: "+params.Name, nil)
	}
	payload, err := run(ctx, s.facade, params.Arguments)
	if err != nil {
		var ipErr invalidParamsErr
		if errors.As(err, &ipErr) {
			return errorResponse(id, ErrCodeInvalidParams, ipErr.msg, ipErr.data)
		}
		return mapDomainError(id, err)
	}
	encoded, mErr := json.Marshal(payload)
	if mErr != nil {
		return errorResponse(id, ErrCodeInternalError, "failed to marshal tool result", mErr.Error())
	}
	return okResponse(id, toolCallResult{Content: []contentItem{{Type: "text", Text: string(encoded)}}})
}
