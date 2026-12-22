package mcp

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"

	"ai-forum/internal/domain"
)

const (
	// DefaultProtocolVersion is the newest MCP revision this server speaks; it is answered when a client asks for an unknown one.
	DefaultProtocolVersion = "2025-11-25"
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

	// ErrCodeRateLimited is an application code for per-caller rate limiting (COST-001).
	ErrCodeRateLimited = -32005
)

// supportedVersions are the revisions whose Streamable HTTP rules this server follows.
var supportedVersions = []string{"2025-11-25", "2025-06-18", "2025-03-26"}

func supportedVersion(v string) bool {
	for _, s := range supportedVersions {
		if s == v {
			return true
		}
	}
	return false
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

// toolCallResult carries text for every client and structuredContent for clients that read it (2025-06-18).
type toolCallResult struct {
	Content           []contentItem `json:"content"`
	StructuredContent any           `json:"structuredContent,omitempty"`
	IsError           bool          `json:"isError,omitempty"`
}

type contentItem struct {
	Type string `json:"type"`
	Text string `json:"text"`
}

func normalizeID(id json.RawMessage) json.RawMessage {
	if len(bytes.TrimSpace(id)) == 0 {
		return json.RawMessage("null")
	}
	return id
}

func okResponse(id json.RawMessage, result any) rpcResponse {
	return rpcResponse{JSONRPC: "2.0", ID: normalizeID(id), Result: result}
}

func errorResponse(id json.RawMessage, code int, message string, data any) rpcResponse {
	return rpcResponse{
		JSONRPC: "2.0",
		ID:      normalizeID(id),
		Error:   &rpcError{Code: code, Message: message, Data: data},
	}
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

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
