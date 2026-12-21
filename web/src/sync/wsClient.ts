import type {
  ForumProceedings,
  ForumSession,
  QaBoardItem,
  SessionSnapshot,
  StageEvent,
  WsMessage,
} from "../protocol/forum";

export type SyncConnectionState = "connecting" | "connected" | "reconnecting" | "offline";

const BASE_RECONNECT_DELAY_MS = 500;
const MAX_RECONNECT_DELAY_MS = 5000;

export function computeReconnectDelayMs(attempt: number): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  return Math.min(BASE_RECONNECT_DELAY_MS * 2 ** safeAttempt, MAX_RECONNECT_DELAY_MS);
}

function mergeStageEvents(existing: readonly StageEvent[], incoming: StageEvent): StageEvent[] {
  const duplicateIndex = existing.findIndex(
    (item) => item.id === incoming.id || item.seq === incoming.seq,
  );
  if (duplicateIndex !== -1) {
    return [...existing];
  }
  return [...existing, incoming].sort((a, b) => a.seq - b.seq);
}

function upsertQaItem(existing: readonly QaBoardItem[], incoming: QaBoardItem): QaBoardItem[] {
  if (!incoming || typeof incoming.id !== "string" || incoming.id.trim() === "") {
    return [...existing];
  }
  const index = existing.findIndex((item) => item.id === incoming.id);
  if (index === -1) {
    return [...existing, incoming];
  }
  const next = [...existing];
  next[index] = incoming;
  return next;
}

export function applyWsMessage(
  prev: SessionSnapshot | null,
  msg: WsMessage,
): SessionSnapshot | null {
  switch (msg.type) {
    case "snapshot": {
      return msg.payload as SessionSnapshot;
    }
    case "stage_event": {
      if (!prev) {
        return null;
      }
      const incoming = msg.payload as StageEvent;
      return {
        ...prev,
        stage_events: mergeStageEvents(prev.stage_events ?? [], incoming),
      };
    }
    case "session_update": {
      if (!prev) {
        return null;
      }
      const session = msg.payload as ForumSession;
      return {
        ...prev,
        session: {
          ...prev.session,
          ...session,
        },
        frame: session.frame ?? prev.frame,
        proceedings: session.proceedings ?? prev.proceedings,
      };
    }
    case "qa_update": {
      if (!prev) {
        return null;
      }
      const payload = msg.payload;
      const qaItems = Array.isArray(payload)
        ? (payload as QaBoardItem[])
        : upsertQaItem(prev.qa_items ?? [], payload as QaBoardItem);
      return {
        ...prev,
        qa_items: qaItems,
      };
    }
    case "proceedings": {
      if (!prev) {
        return null;
      }
      const proceedings = msg.payload as ForumProceedings;
      return {
        ...prev,
        session: {
          ...prev.session,
          proceedings,
        },
        proceedings,
      };
    }
    case "error": {
      return prev;
    }
  }
}

export interface WebSocketLike {
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent<string>) => void) | null;
  onerror: ((event: Event) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  close(code?: number, reason?: string): void;
}

type WebSocketFactory = (url: string) => WebSocketLike;

interface SessionSyncClientOptions {
  sessionId: string;
  baseUrl?: string;
  webSocketFactory?: WebSocketFactory;
  onSnapshot?: (snapshot: SessionSnapshot) => void;
  onStateChange?: (state: SyncConnectionState) => void;
  onError?: (message: string) => void;
}

function buildWsUrl(sessionId: string, baseUrl?: string): string {
  const encodedId = encodeURIComponent(sessionId);
  if (baseUrl) {
    const normalized = baseUrl.replace(/\/+$/, "");
    if (normalized.startsWith("ws://") || normalized.startsWith("wss://")) {
      return `${normalized}/ws/sessions/${encodedId}`;
    }
    if (normalized.startsWith("http://")) {
      return `ws://${normalized.slice("http://".length)}/ws/sessions/${encodedId}`;
    }
    if (normalized.startsWith("https://")) {
      return `wss://${normalized.slice("https://".length)}/ws/sessions/${encodedId}`;
    }
    return `ws://${normalized}/ws/sessions/${encodedId}`;
  }

  const location = globalThis.location;
  const protocol = location?.protocol === "https:" ? "wss:" : "ws:";
  const host = location?.host || "localhost";
  return `${protocol}//${host}/ws/sessions/${encodedId}`;
}

export class SessionSyncClient {
  private readonly sessionId: string;
  private readonly baseUrl?: string;
  private readonly webSocketFactory: WebSocketFactory;
  private readonly onSnapshot?: (snapshot: SessionSnapshot) => void;
  private readonly onStateChange?: (state: SyncConnectionState) => void;
  private readonly onError?: (message: string) => void;

  private socket: WebSocketLike | null = null;
  private snapshot: SessionSnapshot | null = null;
  private state: SyncConnectionState = "connecting";
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(options: SessionSyncClientOptions) {
    this.sessionId = options.sessionId;
    this.baseUrl = options.baseUrl;
    this.webSocketFactory = options.webSocketFactory ?? ((url) => new WebSocket(url));
    this.onSnapshot = options.onSnapshot;
    this.onStateChange = options.onStateChange;
    this.onError = options.onError;
  }

  getSnapshot(): SessionSnapshot | null {
    return this.snapshot;
  }

  getState(): SyncConnectionState {
    return this.state;
  }

  connect(): void {
    if (this.disposed) {
      return;
    }
    this.clearReconnectTimer();
    this.setState(this.reconnectAttempt > 0 ? "reconnecting" : "connecting");

    const url = buildWsUrl(this.sessionId, this.baseUrl);
    const socket = this.webSocketFactory(url);
    this.socket = socket;

    socket.onopen = () => {
      if (this.disposed || this.socket !== socket) {
        return;
      }
      this.reconnectAttempt = 0;
      this.setState("connected");
    };

    socket.onmessage = (event) => {
      if (this.disposed || this.socket !== socket) {
        return;
      }
      this.handleMessage(event.data);
    };

    socket.onerror = () => {
      if (this.disposed || this.socket !== socket) {
        return;
      }
      this.onError?.("WebSocket connection error");
    };

    socket.onclose = () => {
      if (this.socket !== socket) {
        return;
      }
      this.socket = null;
      if (this.disposed) {
        this.setState("offline");
        return;
      }
      this.scheduleReconnect();
    };
  }

  dispose(): void {
    this.disposed = true;
    this.clearReconnectTimer();
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      socket.close(1000, "client disposed");
    }
    this.setState("offline");
  }

  private handleMessage(raw: string): void {
    let msg: WsMessage;
    try {
      msg = JSON.parse(raw) as WsMessage;
    } catch {
      this.onError?.("Failed to parse WebSocket message");
      return;
    }

    if (msg.type === "error") {
      const payload = msg.payload as { error?: string } | undefined;
      this.onError?.(payload?.error ?? "Server reported WebSocket error");
      return;
    }

    const nextSnapshot = applyWsMessage(this.snapshot, msg);
    if (nextSnapshot && nextSnapshot !== this.snapshot) {
      this.snapshot = nextSnapshot;
      this.onSnapshot?.(nextSnapshot);
    }
  }

  private scheduleReconnect(): void {
    this.clearReconnectTimer();
    const delay = computeReconnectDelayMs(this.reconnectAttempt);
    this.reconnectAttempt += 1;
    this.setState("reconnecting");
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private setState(next: SyncConnectionState): void {
    if (this.state === next) {
      return;
    }
    this.state = next;
    this.onStateChange?.(next);
  }
}
