import * as fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type ForumSession,
  type Point,
  PROTOCOL_SCHEMA_VERSION,
  type SessionSnapshot,
  type StageEvent,
  type WsMessage,
} from "../protocol/forum";
import { formatKoreanError, toIntervention } from "../sessionErrors";
import { createForumClient } from "./forumClient";
import type { SyncConnectionState, WebSocketLike } from "./liveSocket";
import { applyWsMessage, mergePoints, mergeSnapshot, mergeStageEventLists } from "./snapshot";
import { SessionSyncClient } from "./wsClient";

function makeSession(overrides: Partial<ForumSession> = {}): ForumSession {
  return {
    id: "sess-1",
    schema_version: PROTOCOL_SCHEMA_VERSION,
    topic: "AI Safety",
    blueprint: { id: "bp-1", name: "Standard", phases: [] },
    current_phase_index: 0,
    current_stage: "keynote",
    control_mode: "auto_mode",
    status: "running",
    participants: [],
    created_at: "2026-12-21T00:00:00Z",
    updated_at: "2026-12-21T00:00:00Z",
    ...overrides,
  };
}

function makeSnapshot(overrides: Partial<SessionSnapshot> = {}): SessionSnapshot {
  return { session: makeSession(), stage_events: [], qa_items: [], ...overrides };
}

function makeStageEvent(id: string, seq: number): StageEvent {
  return {
    id,
    session_id: "sess-1",
    schema_version: PROTOCOL_SCHEMA_VERSION,
    seq,
    phase_id: "p1",
    stage: "keynote",
    speaker_id: "mod-1",
    speech_act: "frame",
    summary: `Summary ${seq}`,
    body: `Body ${seq}`,
    token_count: 10,
    timestamp: "2026-12-21T00:00:01Z",
  };
}

class MockWebSocket implements WebSocketLike {
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent<string>) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  closed = false;

  constructor(public readonly url: string) {}
  close(): void {
    this.closed = true;
    this.onclose?.({} as CloseEvent);
  }
  emitOpen(): void {
    this.onopen?.({} as Event);
  }
  emitMessage(msg: WsMessage): void {
    this.onmessage?.({ data: JSON.stringify(msg) } as MessageEvent<string>);
  }
  emitClose(): void {
    this.onclose?.({} as CloseEvent);
  }
}

describe("sync and mapping contracts", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("retains last snapshot on close, reconnects with backoff, and stops on dispose", () => {
    vi.useFakeTimers();
    const sockets: MockWebSocket[] = [];
    const states: SyncConnectionState[] = [];

    const client = new SessionSyncClient({
      sessionId: "sess/1",
      baseUrl: "http://localhost:8080",
      webSocketFactory: (url) => {
        const ws = new MockWebSocket(url);
        sockets.push(ws);
        return ws;
      },
      onStateChange: (state) => states.push(state),
    });

    client.connect();
    expect(sockets[0].url).toBe("ws://localhost:8080/ws/sessions/sess%2F1");
    sockets[0].emitOpen();
    expect(states.at(-1)).toBe("connected");

    sockets[0].emitMessage({
      type: "snapshot",
      session_id: "sess-1",
      schema_version: PROTOCOL_SCHEMA_VERSION,
      payload: makeSnapshot({ stage_events: [makeStageEvent("evt-1", 1)] }),
      timestamp: "2026-12-21T00:00:02Z",
    });
    sockets[0].emitClose();
    expect(states.at(-1)).toBe("reconnecting");
    expect(client.getSnapshot()?.stage_events).toHaveLength(1);

    vi.advanceTimersByTime(499);
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(2);

    client.dispose();
    expect(states.at(-1)).toBe("offline");
    vi.advanceTimersByTime(10000);
    expect(sockets).toHaveLength(2);
  });

  it("data_001: merge is idempotent, order-independent, and stale snapshots never shrink events", async () => {
    const eventArb = fc
      .integer({ min: 1, max: 50 })
      .map((seq) => makeStageEvent(`evt-${seq}`, seq));

    await fc.assert(
      fc.property(
        fc.uniqueArray(eventArb, { maxLength: 20, selector: (e) => e.seq }),
        fc.uniqueArray(eventArb, { maxLength: 20, selector: (e) => e.seq }),
        (rawA, rawB) => {
          const a = [...rawA].sort((x, y) => x.seq - y.seq);
          const b = [...rawB].sort((x, y) => x.seq - y.seq);
          const ab = mergeStageEventLists(a, b);
          const ba = mergeStageEventLists(b, a);
          const abSeqs = ab.map((e) => e.seq);

          expect(abSeqs).toEqual(ba.map((e) => e.seq));
          expect(new Set(abSeqs).size).toBe(abSeqs.length);
          expect(mergeStageEventLists(ab, ab).map((e) => e.seq)).toEqual(abSeqs);

          const full = makeSnapshot({ stage_events: ab });
          const older = makeSnapshot({ stage_events: a });
          expect(mergeSnapshot(full, older).stage_events?.map((e) => e.seq)).toEqual(abSeqs);
        },
      ),
    );
  });

  it("data_001: the newest session wins in any arrival order, over REST or WebSocket", async () => {
    // 자릿수가 다른 소수 초를 섞는다. 서버는 끝자리 0을 떼고 보낸다.
    const stamp = (ms: number) =>
      `2026-12-21T00:00:${String(ms / 1000).padStart(2, "0")}Z`.replace(/:(\d)\./, ":0$1.");
    const arrival = fc.record({ ms: fc.nat(9_999), overRest: fc.boolean() });
    await fc.assert(
      fc.property(fc.uniqueArray(arrival, { minLength: 1, selector: (a) => a.ms }), (arrivals) => {
        const newest = Math.max(...arrivals.map((a) => a.ms));
        const last = arrivals.reduce<SessionSnapshot | null>((prev, { ms, overRest }) => {
          const session = makeSession({ topic: `v${ms}`, updated_at: stamp(ms) });
          return !prev || overRest
            ? mergeSnapshot(prev, makeSnapshot({ session }))
            : applyWsMessage(prev, {
                type: "session_update",
                session_id: session.id,
                schema_version: PROTOCOL_SCHEMA_VERSION,
                payload: session,
                timestamp: session.updated_at,
              });
        }, null);
        expect(last?.session.topic).toBe(`v${newest}`);
      }),
    );
  });

  it("data_001: newer socket state wins over boot snapshot and older boot never overwrites socket", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 20 }),
        fc.integer({ min: 1, max: 20 }),
        (bootSeq, delta) => {
          const socketSeq = bootSeq + delta;
          const bootSnap = makeSnapshot({
            session: makeSession({ topic: "boot", updated_at: "2026-12-21T00:00:01Z" }),
            stage_events: [makeStageEvent(`evt-${bootSeq}`, bootSeq)],
          });
          const socketSnap = makeSnapshot({
            session: makeSession({ topic: "socket", updated_at: "2026-12-21T00:00:02Z" }),
            stage_events: [
              makeStageEvent(`evt-${bootSeq}`, bootSeq),
              makeStageEvent(`evt-${socketSeq}`, socketSeq),
            ],
          });
          const ws = new MockWebSocket("ws://localhost:8080/ws/sessions/sess-1");
          const client = new SessionSyncClient({
            sessionId: "sess-1",
            baseUrl: "http://localhost:8080",
            webSocketFactory: () => ws,
          });

          client.applySnapshot(bootSnap);
          client.connect();
          ws.emitOpen();
          ws.emitMessage({
            type: "snapshot",
            session_id: "sess-1",
            schema_version: PROTOCOL_SCHEMA_VERSION,
            payload: socketSnap,
            timestamp: socketSnap.session.updated_at,
          });
          expect(client.getSnapshot()?.session.topic).toBe("socket");
          expect(client.getSnapshot()?.stage_events?.map((e) => e.seq)).toEqual([
            bootSeq,
            socketSeq,
          ]);

          client.applySnapshot(bootSnap);
          expect(client.getSnapshot()?.session.topic).toBe("socket");
          client.dispose();
        },
      ),
    );
  });

  it("propagates REST JSON error messages", async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ error: "session not found" }), {
          status: 404,
          headers: { "content-type": "application/json" },
        }),
    );
    const client = createForumClient({ fetchImpl: fetchMock });
    await expect(client.getSnapshot("missing")).rejects.toThrow("session not found");
  });

  it("data_005: mergePoints keeps higher seq, first-seen order, and is idempotent across board_update", async () => {
    const pointArb = fc.record({
      id: fc.constantFrom("p1", "p2", "p3", "p4"),
      title: fc.constant("쟁점"),
      status: fc.constantFrom("open" as const, "contested" as const, "settled" as const),
      seq: fc.integer({ min: 1, max: 30 }),
    });
    await fc.assert(
      fc.property(
        fc.uniqueArray(pointArb, { maxLength: 10, selector: (p) => p.id }),
        fc.uniqueArray(pointArb, { maxLength: 10, selector: (p) => p.id }),
        (a: Point[], b: Point[]) => {
          const ab = mergePoints(a, b);
          const ba = mergePoints(b, a);
          const byId = (list: Point[]) => Object.fromEntries(list.map((p) => [p.id, p.seq]));

          expect(byId(ab)).toEqual(byId(ba));
          expect(mergePoints(ab, ab)).toBe(ab);

          const snap = makeSnapshot({ points: ab });
          const after = applyWsMessage(snap, {
            type: "board_update",
            session_id: "sess-1",
            schema_version: PROTOCOL_SCHEMA_VERSION,
            payload: a,
            timestamp: "2026-12-21T00:00:02Z",
          });
          expect(after).toBe(snap);
        },
      ),
    );
  });

  it("twin_002: maps StageCommand and formats Korean errors", () => {
    expect(toIntervention({ kind: "give_floor", actorId: "s1" })).toEqual({
      kind: "select_speaker",
      target_id: "s1",
    });
    expect(toIntervention({ kind: "rebut", actorId: "s2", opponentId: "s1" })).toEqual({
      kind: "direct_rebuttal",
      target_id: "s2",
      payload: { opponent_id: "s1" },
    });
    expect(formatKoreanError(new Error("WebSocket connection error"))).toContain("실시간 연결");
    expect(formatKoreanError(new Error("session not found"))).toContain("찾을 수 없어요");
    expect(formatKoreanError(new Error("이미 처리된 질문이에요."))).toBe("이미 처리된 질문이에요.");
  });
});
