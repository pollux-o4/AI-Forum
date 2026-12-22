package httpadapter

import (
	"context"
	"encoding/json"
	"net/http"
	"sync"
	"time"

	"github.com/coder/websocket"

	"ai-forum/internal/domain"
)

const wsClientQueueCap = 64

// Hub manages per-session WebSocket subscribers and implements domain.EventBroadcaster
// without blocking the orchestrator (FORUM-001, COST-001).
type Hub struct {
	mu      sync.RWMutex
	clients map[string]map[*wsClient]struct{}
}

type wsClient struct {
	send chan []byte
	done chan struct{}
}

// NewHub constructs an empty WebSocket Hub.
func NewHub() *Hub {
	return &Hub{
		clients: make(map[string]map[*wsClient]struct{}),
	}
}

func (h *Hub) subscribe(sessionID string) *wsClient {
	c := &wsClient{
		send: make(chan []byte, wsClientQueueCap),
		done: make(chan struct{}),
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.clients[sessionID] == nil {
		h.clients[sessionID] = make(map[*wsClient]struct{})
	}
	h.clients[sessionID][c] = struct{}{}
	return c
}

func (h *Hub) unsubscribe(sessionID string, c *wsClient) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if set, ok := h.clients[sessionID]; ok {
		delete(set, c)
		if len(set) == 0 {
			delete(h.clients, sessionID)
		}
	}
	close(c.done)
}

// Publish serializes payload as JSON and fans it out to all subscribers of sessionID.
// Slow clients never block the caller; the oldest queued frame is dropped or the message is skipped.
func (h *Hub) Publish(sessionID string, payload any) {
	var msg domain.WsMessage
	switch v := payload.(type) {
	case domain.WsMessage:
		msg = v
		if msg.SessionID == "" {
			msg.SessionID = sessionID
		}
		if msg.SchemaVersion == "" {
			msg.SchemaVersion = domain.SchemaVersion
		}
		if msg.Timestamp.IsZero() {
			msg.Timestamp = time.Now().UTC()
		}
	case *domain.WsMessage:
		if v == nil {
			return
		}
		msg = *v
		if msg.SessionID == "" {
			msg.SessionID = sessionID
		}
		if msg.SchemaVersion == "" {
			msg.SchemaVersion = domain.SchemaVersion
		}
		if msg.Timestamp.IsZero() {
			msg.Timestamp = time.Now().UTC()
		}
	default:
		msg = domain.WsMessage{
			Type:          domain.WsStageEvent,
			SessionID:     sessionID,
			SchemaVersion: domain.SchemaVersion,
			Payload:       payload,
			Timestamp:     time.Now().UTC(),
		}
	}

	raw, err := json.Marshal(msg)
	if err != nil {
		return
	}

	h.mu.RLock()
	set := h.clients[sessionID]
	if len(set) == 0 {
		h.mu.RUnlock()
		return
	}
	targets := make([]*wsClient, 0, len(set))
	for c := range set {
		targets = append(targets, c)
	}
	h.mu.RUnlock()

	for _, c := range targets {
		select {
		case <-c.done:
			continue
		case c.send <- raw:
		default:
			// Drop oldest frame to keep slow clients from stalling the orchestrator.
			select {
			case <-c.send:
			default:
			}
			select {
			case <-c.done:
			case c.send <- raw:
			default:
			}
		}
	}
}

// ServeWS upgrades the HTTP connection to a WebSocket, immediately sends a full
// session snapshot, and streams subsequent Publish messages until closed.
func (h *Hub) ServeWS(
	w http.ResponseWriter,
	r *http.Request,
	sessionID string,
	loadSnapshot func(ctx context.Context) (domain.SessionSnapshot, error),
) {
	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{CompressionMode: websocket.CompressionNoContextTakeover})
	if err != nil {
		return
	}
	defer func() { _ = conn.Close(websocket.StatusNormalClosure, "closing") }()

	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()

	// Subscribe before loading snapshot so events emitted concurrently are not missed.
	client := h.subscribe(sessionID)
	defer h.unsubscribe(sessionID, client)

	if loadSnapshot != nil {
		snap, err := loadSnapshot(ctx)
		if err != nil {
			_ = conn.Close(websocket.StatusInternalError, "snapshot unavailable")
			return
		}
		initMsg := domain.WsMessage{
			Type:          domain.WsSnapshot,
			SessionID:     sessionID,
			SchemaVersion: domain.SchemaVersion,
			Payload:       snap,
			Timestamp:     time.Now().UTC(),
		}
		raw, err := json.Marshal(initMsg)
		if err != nil {
			_ = conn.Close(websocket.StatusInternalError, "marshal snapshot failed")
			return
		}
		writeCtx, writeCancel := context.WithTimeout(ctx, 5*time.Second)
		err = conn.Write(writeCtx, websocket.MessageText, raw)
		writeCancel()
		if err != nil {
			return
		}
	}

	// Drain inbound frames so client pings/close frames are processed promptly.
	go func() {
		defer cancel()
		for {
			if _, _, err := conn.Read(ctx); err != nil {
				return
			}
		}
	}()

	for {
		select {
		case <-ctx.Done():
			return
		case <-client.done:
			return
		case data := <-client.send:
			writeCtx, writeCancel := context.WithTimeout(ctx, 5*time.Second)
			err := conn.Write(writeCtx, websocket.MessageText, data)
			writeCancel()
			if err != nil {
				return
			}
		}
	}
}
