import type { QaBoardItem, SessionSnapshot, WsMessage } from "../protocol/forum";
import { LiveSocket, liveUrl, type SyncConnectionState, type WebSocketFactory } from "./liveSocket";
import { applyWsMessage, mergeQaItem, mergeSnapshot } from "./snapshot";

interface SessionSyncClientOptions {
  sessionId: string;
  baseUrl?: string;
  webSocketFactory?: WebSocketFactory;
  onSnapshot?: (snapshot: SessionSnapshot) => void;
  onStateChange?: (state: SyncConnectionState) => void;
  onError?: (message: string) => void;
}

/** 포럼 하나의 최신 상태. 어느 길로 온 값이든 snapshot.ts의 규칙으로 합친다. */
export class SessionSyncClient {
  private readonly live: LiveSocket;
  private snapshot: SessionSnapshot | null = null;

  constructor(private readonly options: SessionSyncClientOptions) {
    this.live = new LiveSocket({
      url: liveUrl(`/ws/sessions/${encodeURIComponent(options.sessionId)}`, options.baseUrl),
      open: options.webSocketFactory,
      onMessage: (raw) => this.handleMessage(raw),
      onStateChange: options.onStateChange,
    });
  }

  getSnapshot(): SessionSnapshot | null {
    return this.snapshot;
  }

  getState(): SyncConnectionState {
    return this.live.state;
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
    this.live.connect();
  }

  dispose(): void {
    this.live.dispose();
  }

  private handleMessage(raw: string): void {
    let msg: WsMessage;
    try {
      msg = JSON.parse(raw) as WsMessage;
    } catch {
      this.options.onError?.("실시간 메시지를 해석하지 못했습니다.");
      return;
    }

    if (msg.type === "error") {
      const payload = msg.payload as { error?: string } | undefined;
      this.options.onError?.(payload?.error ?? "실시간 동기화 중 오류가 발생했습니다.");
      return;
    }

    this.commit(applyWsMessage(this.snapshot, msg));
  }

  private commit(next: SessionSnapshot | null): void {
    if (!next || next === this.snapshot) return;
    this.snapshot = next;
    this.options.onSnapshot?.(next);
  }
}
