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

export type WebSocketFactory = (url: string) => WebSocketLike;

/** 같은 서버의 실시간 주소. */
export function liveUrl(
  path: string,
  baseUrl: string = globalThis.location?.origin ?? "http://localhost",
): string {
  const base = baseUrl.replace(/\/+$/, "");
  return `${/^(ws|http)s?:/.test(base) ? base.replace(/^http/, "ws") : `ws://${base}`}${path}`;
}

interface LiveSocketOptions {
  url: string;
  open?: WebSocketFactory;
  onMessage: (raw: string) => void;
  onStateChange?: (state: SyncConnectionState) => void;
}

/** 끊기면 간격을 늘려 가며 다시 잇는 연결. 받은 글의 뜻은 쓰는 쪽이 안다. */
export class LiveSocket {
  private socket: WebSocketLike | null = null;
  private current: SyncConnectionState = "connecting";
  private attempt = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;

  constructor(private readonly options: LiveSocketOptions) {}

  get state(): SyncConnectionState {
    return this.current;
  }

  connect(): void {
    if (this.disposed) return;
    clearTimeout(this.timer);
    this.setState(this.attempt > 0 ? "reconnecting" : "connecting");
    const { open = (url: string) => new WebSocket(url), url, onMessage } = this.options;
    const socket = open(url);
    this.socket = socket;
    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.attempt = 0;
      this.setState("connected");
    };
    socket.onmessage = (event) => {
      if (this.socket === socket) onMessage(event.data);
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      const delay = computeReconnectDelayMs(this.attempt);
      this.attempt += 1;
      this.setState("reconnecting");
      this.timer = setTimeout(() => this.connect(), delay);
    };
  }

  dispose(): void {
    this.disposed = true;
    clearTimeout(this.timer);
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

  private setState(next: SyncConnectionState): void {
    if (this.current === next) return;
    this.current = next;
    this.options.onStateChange?.(next);
  }
}
