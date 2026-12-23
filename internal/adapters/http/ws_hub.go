package httpadapter

import (
	"context"
	"encoding/json"
	"net/http"
	"sync"
	"time"

	"github.com/coder/websocket"

	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

const (
	wsClientQueueCap = 64
	wsWriteTimeout   = 5 * time.Second
	// wsPingEvery keeps quiet screens connected: hosts close connections that say nothing for a minute.
	// It also finds phones that vanished without saying goodbye.
	wsPingEvery = 25 * time.Second
)

// Hub manages per-session WebSocket subscribers and implements domain.EventBroadcaster
// without blocking the orchestrator (FORUM-001, COST-001).
type Hub struct {
	mu      sync.RWMutex
	clients map[string]map[*wsClient]struct{}

	pingEvery time.Duration
	streams   *openStreams
}

type wsClient struct {
	send chan []byte
	done chan struct{}
	cut  context.CancelFunc
}

// NewHub constructs an empty WebSocket Hub.
func NewHub() *Hub {
	return &Hub{
		clients:   make(map[string]map[*wsClient]struct{}),
		pingEvery: wsPingEvery,
		streams:   newOpenStreams(openStreamsLimit),
	}
}

func (h *Hub) subscribe(sessionID string, cut context.CancelFunc) *wsClient {
	c := &wsClient{
		send: make(chan []byte, wsClientQueueCap),
		done: make(chan struct{}),
		cut:  cut,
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
// Slow clients never block the caller; one that falls too far behind is disconnected.
func (h *Hub) Publish(sessionID string, payload any) {
	var raw []byte
	var err error
	switch v := payload.(type) {
	case app.RoomView:
		raw, err = json.Marshal(v)
	case *app.RoomView:
		if v == nil {
			return
		}
		raw, err = json.Marshal(v)
	case domain.WsMessage:
		raw, err = json.Marshal(normalizeWsMessage(sessionID, v))
	case *domain.WsMessage:
		if v == nil {
			return
		}
		raw, err = json.Marshal(normalizeWsMessage(sessionID, *v))
	default:
		raw, err = json.Marshal(normalizeWsMessage(sessionID, domain.WsMessage{
			Type:    domain.WsStageEvent,
			Payload: payload,
		}))
	}
	if err != nil {
		return
	}
	h.fanout(sessionID, raw)
}

func normalizeWsMessage(sessionID string, msg domain.WsMessage) domain.WsMessage {
	if msg.SessionID == "" {
		msg.SessionID = sessionID
	}
	if msg.SchemaVersion == "" {
		msg.SchemaVersion = domain.SchemaVersion
	}
	if msg.Timestamp.IsZero() {
		msg.Timestamp = time.Now().UTC()
	}
	return msg
}

func (h *Hub) fanout(sessionID string, raw []byte) {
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
			// Messages carry only what changed, so none may go missing. A screen this far behind is cut
			// off without stalling the others; it reconnects and starts from a fresh snapshot.
			c.cut()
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
	h.serveStream(w, r, sessionID, func(ctx context.Context) ([]byte, error) {
		if loadSnapshot == nil {
			return nil, nil
		}
		snap, err := loadSnapshot(ctx)
		if err != nil {
			return nil, err
		}
		return json.Marshal(normalizeWsMessage(sessionID, domain.WsMessage{
			Type:    domain.WsSnapshot,
			Payload: snap,
		}))
	})
}

// ServeRoomWS upgrades the HTTP connection to a WebSocket and streams raw RoomView JSON frames.
func (h *Hub) ServeRoomWS(
	w http.ResponseWriter,
	r *http.Request,
	roomID string,
	loadView func(ctx context.Context) (app.RoomView, error),
) {
	h.serveStream(w, r, roomID, func(ctx context.Context) ([]byte, error) {
		view, err := loadView(ctx)
		if err != nil {
			return nil, err
		}
		return json.Marshal(view)
	})
}

func (h *Hub) serveStream(
	w http.ResponseWriter,
	r *http.Request,
	key string,
	loadInitial func(ctx context.Context) ([]byte, error),
) {
	leave, ok := h.streams.enter(r)
	if !ok {
		writeStatusError(w, errTooManyStreams)
		return
	}
	defer leave()
	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{CompressionMode: websocket.CompressionNoContextTakeover})
	if err != nil {
		return
	}
	defer func() { _ = conn.Close(websocket.StatusNormalClosure, "closing") }()

	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()

	// Subscribe before loading initial state so events emitted concurrently are not missed.
	client := h.subscribe(key, cancel)
	defer h.unsubscribe(key, client)

	if loadInitial != nil {
		raw, err := loadInitial(ctx)
		if err != nil {
			_ = conn.Close(websocket.StatusInternalError, "snapshot unavailable")
			return
		}
		if len(raw) > 0 {
			if err := writeText(ctx, conn, raw); err != nil {
				return
			}
		}
	}

	// Drain inbound frames so pongs and close frames are processed promptly.
	go func() {
		defer cancel()
		for {
			if _, _, err := conn.Read(ctx); err != nil {
				return
			}
		}
	}()

	alive := time.NewTicker(h.pingEvery)
	defer alive.Stop()
	for {
		var err error
		select {
		case <-ctx.Done():
			return
		case <-client.done:
			return
		case data := <-client.send:
			err = writeText(ctx, conn, data)
		case <-alive.C:
			err = ping(ctx, conn)
		}
		if err != nil {
			return
		}
	}
}

func writeText(ctx context.Context, conn *websocket.Conn, data []byte) error {
	ctx, cancel := context.WithTimeout(ctx, wsWriteTimeout)
	defer cancel()
	return conn.Write(ctx, websocket.MessageText, data)
}

func ping(ctx context.Context, conn *websocket.Conn) error {
	ctx, cancel := context.WithTimeout(ctx, wsWriteTimeout)
	defer cancel()
	return conn.Ping(ctx)
}
