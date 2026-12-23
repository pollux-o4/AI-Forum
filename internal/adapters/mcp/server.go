package mcp

import (
	"bufio"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
)

// Option configures a Server.
type Option func(*Server)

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

// WithRateLimiter limits tools/call per caller (seat key, remote address, or stdio).
func WithRateLimiter(rl *RateLimiter) Option {
	return func(s *Server) { s.limiter = rl }
}

// Server exposes MCP tools over HTTP and stdio.
type Server struct {
	rooms        Rooms
	limiter      *RateLimiter
	name         string
	version      string
	instructions string
	tools        []toolSpec
}

type callerKey struct{}

type seatKeyCtx struct{}

const defaultInstructions = "포럼 주인이 준 초대 코드로 손님이 되려면 join_room을 쓰세요. 전문가 도구는 자리 없이 쓸 수 있습니다."

// NewServer builds an MCP server. A nil rooms lists only the expert tools, which need no seat.
func NewServer(rooms Rooms, opts ...Option) *Server {
	s := &Server{
		rooms:        rooms,
		name:         DefaultServerName,
		version:      DefaultServerVersion,
		instructions: defaultInstructions,
	}
	for _, opt := range opts {
		if opt != nil {
			opt(s)
		}
	}
	s.tools = availableTools(rooms != nil)
	return s
}

// ServeHTTP implements the Streamable HTTP transport at the MCP endpoint.
// GET is answered 405 because this server opens no SSE stream; it is allowed by the spec.
func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if !originAllowed(r) {
		writeJSON(w, http.StatusForbidden, errorResponse(nil, ErrCodeInvalidRequest, "origin not allowed", nil))
		return
	}
	if v := r.Header.Get("MCP-Protocol-Version"); v != "" && !supportedVersion(v) {
		writeJSON(w, http.StatusBadRequest, errorResponse(nil, ErrCodeInvalidRequest, "unsupported MCP-Protocol-Version: "+v, nil))
		return
	}
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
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
	ctx := context.WithValue(r.Context(), callerKey{}, remoteHost(r))
	resp, respond := s.handle(ctx, body)
	if !respond {
		w.WriteHeader(http.StatusAccepted)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

// originAllowed rejects a browser origin whose host is not the host the request was sent to (DNS rebinding).
// Requests without an Origin header come from non-browser clients and are allowed.
func originAllowed(r *http.Request) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	u, err := url.Parse(origin)
	if err != nil || u.Host == "" {
		return false
	}
	return strings.EqualFold(u.Host, r.Host)
}

func remoteHost(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// ServeStdio reads newline-delimited JSON-RPC from r. Requests run concurrently so that a blocking
// wait_turn never holds up other messages; responses are written one at a time.
func (s *Server) ServeStdio(ctx context.Context, r io.Reader, w io.Writer) error {
	scanner := bufio.NewScanner(r)
	scanner.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
	var (
		wg       sync.WaitGroup
		writeMu  sync.Mutex
		writeErr error
	)
	ctx = context.WithValue(ctx, callerKey{}, "stdio")
	for scanner.Scan() {
		if ctx.Err() != nil {
			break
		}
		line := append([]byte(nil), bytes.TrimSpace(scanner.Bytes())...)
		if len(line) == 0 {
			continue
		}
		wg.Add(1)
		go func() {
			defer wg.Done()
			resp, respond := s.handle(ctx, line)
			if !respond {
				return
			}
			encoded, err := json.Marshal(resp)
			writeMu.Lock()
			defer writeMu.Unlock()
			if err == nil {
				_, err = fmt.Fprintf(w, "%s\n", encoded)
			}
			if err != nil && writeErr == nil {
				writeErr = fmt.Errorf("write rpc response: %w", err)
			}
		}()
	}
	wg.Wait()
	writeMu.Lock()
	defer writeMu.Unlock()
	if writeErr != nil {
		return writeErr
	}
	if err := scanner.Err(); err != nil && !errors.Is(err, io.EOF) && ctx.Err() == nil {
		return err
	}
	return nil
}

// handle answers one JSON-RPC message. respond is false for notifications and client responses,
// which get 202 Accepted and no body.
func (s *Server) handle(ctx context.Context, raw []byte) (rpcResponse, bool) {
	var req rpcRequest
	if err := json.Unmarshal(raw, &req); err != nil {
		return errorResponse(nil, ErrCodeParseError, "invalid JSON", err.Error()), true
	}
	if req.JSONRPC != "2.0" {
		return errorResponse(req.ID, ErrCodeInvalidRequest, "invalid JSON-RPC 2.0 request", nil), true
	}
	if req.Method == "" {
		if len(bytes.TrimSpace(req.ID)) == 0 {
			return errorResponse(nil, ErrCodeInvalidRequest, "missing method", nil), true
		}
		// A response to a request this server never sends: accepted and ignored.
		return rpcResponse{}, false
	}
	if len(bytes.TrimSpace(req.ID)) == 0 {
		return rpcResponse{}, false // notification
	}
	return s.dispatch(ctx, req), true
}

func (s *Server) dispatch(ctx context.Context, req rpcRequest) rpcResponse {
	switch req.Method {
	case "initialize":
		return s.initialize(req)
	case "ping":
		return okResponse(req.ID, map[string]any{})
	case "tools/list":
		defs := make([]toolDef, 0, len(s.tools))
		for _, t := range s.tools {
			defs = append(defs, t.def)
		}
		return okResponse(req.ID, map[string]any{"tools": defs})
	case "tools/call":
		return s.callTool(ctx, req.ID, req.Params)
	default:
		return errorResponse(req.ID, ErrCodeMethodNotFound, "method not found: "+req.Method, nil)
	}
}

func (s *Server) initialize(req rpcRequest) rpcResponse {
	var params struct {
		ProtocolVersion string `json:"protocolVersion"`
	}
	_ = json.Unmarshal(req.Params, &params)
	version := DefaultProtocolVersion
	if supportedVersion(params.ProtocolVersion) {
		version = params.ProtocolVersion
	}
	return okResponse(req.ID, map[string]any{
		"protocolVersion": version,
		"capabilities":    map[string]any{"tools": map[string]any{"listChanged": false}},
		"serverInfo":      map[string]any{"name": s.name, "version": s.version},
		"instructions":    s.instructions,
	})
}

func (s *Server) callTool(ctx context.Context, id json.RawMessage, rawParams json.RawMessage) rpcResponse {
	var params toolCallParams
	if err := json.Unmarshal(rawParams, &params); err != nil {
		return errorResponse(id, ErrCodeInvalidParams, "invalid tools/call params", err.Error())
	}
	spec, ok := s.findTool(params.Name)
	if !ok {
		return errorResponse(id, ErrCodeInvalidParams, "unknown tool: "+params.Name, nil)
	}
	args := params.Arguments
	if len(bytes.TrimSpace(args)) == 0 {
		args = json.RawMessage("{}")
	}
	if err := s.limiter.Allow(callerOf(ctx, args)); err != nil {
		return mapDomainError(id, err)
	}
	out, err := spec.run(ctx, s.rooms, args)
	if err != nil {
		// Tool failures go back as results the model can read and fix (isError), not as protocol errors.
		return okResponse(id, toolCallResult{Content: []contentItem{{Type: "text", Text: err.Error()}}, IsError: true})
	}
	return okResponse(id, toolCallResult{
		Content:           []contentItem{{Type: "text", Text: out.text}},
		StructuredContent: out.structured,
	})
}

func (s *Server) findTool(name string) (toolSpec, bool) {
	for _, t := range s.tools {
		if t.def.Name == name {
			return t, true
		}
	}
	return toolSpec{}, false
}

// callerOf names the caller for rate limiting: the seat key when the call carries one, else the remote host.
func callerOf(ctx context.Context, args json.RawMessage) string {
	if key, ok := ctx.Value(seatKeyCtx{}).(string); ok && key != "" {
		sum := sha256.Sum256([]byte(key))
		return "seat:" + hex.EncodeToString(sum[:]) // hashed so the bucket map never holds a credential
	}
	var seat struct {
		SeatKey string `json:"seat_key"`
	}
	if json.Unmarshal(args, &seat) == nil && seat.SeatKey != "" {
		sum := sha256.Sum256([]byte(seat.SeatKey))
		return "seat:" + hex.EncodeToString(sum[:]) // hashed so the bucket map never holds a credential
	}
	if host, ok := ctx.Value(callerKey{}).(string); ok && host != "" {
		return "host:" + host
	}
	return "stdio"
}
