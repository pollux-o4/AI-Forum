import type { QaBoardItem, SessionSnapshot, WsMessage } from "../protocol/forum";
import { applyWsMessage, mergeQaItem, mergeSnapshot } from "./snapshot";

export type SyncConnectionState = "connecting" | "connected" | "reconnecting" | "offline";

const BASE_RECONNECT_DELAY_MS = 500;
const MAX_RECONNECT_DELAY_MS = 5000;

function computeReconnectDelayMs(attempt: number): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  return Math.min(BASE_RECONNECT_DELAY_MS * 2 ** safeAttempt, MAX_RECONNECT_DELAY_MS);
}

export interface WebSocketLike {
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent<string>) => void) | null;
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

  applySnapshot(next: SessionSnapshot): void {
    this.commit(mergeSnapshot(this.snapshot, next));
  }

  applyQaItem(item: QaBoardItem): void {
    if (!this.snapshot) return;
    const items = this.snapshot.qa_items ?? [];
    const merged = mergeQaItem(items, item);
    if (merged !== items) this.commit({ ...this.snapshot, qa_items: merged });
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
      this.onError?.("실시간 메시지를 해석하지 못했습니다.");
      return;
    }

    if (msg.type === "error") {
      const payload = msg.payload as { error?: string } | undefined;
      this.onError?.(payload?.error ?? "실시간 동기화 중 오류가 발생했습니다.");
      return;
    }

    this.commit(applyWsMessage(this.snapshot, msg));
  }

  private commit(next: SessionSnapshot | null): void {
    if (!next || next === this.snapshot) return;
    this.snapshot = next;
    this.onSnapshot?.(next);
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
