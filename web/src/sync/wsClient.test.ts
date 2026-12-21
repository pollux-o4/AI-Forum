import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type ForumProceedings,
  type ForumSession,
  PROTOCOL_SCHEMA_VERSION,
  type QaBoardItem,
  type SessionSnapshot,
  type StageEvent,
  type WsMessage,
} from "../protocol/forum";
import { createForumClient } from "./forumClient";
import {
  applyWsMessage,
  computeReconnectDelayMs,
  SessionSyncClient,
  type SyncConnectionState,
  type WebSocketLike,
} from "./wsClient";

function makeSession(overrides: Partial<ForumSession> = {}): ForumSession {
  return {
    id: "sess-1",
    schema_version: PROTOCOL_SCHEMA_VERSION,
    topic: "AI Safety Governance",
    blueprint: {
      id: "bp-1",
      name: "Standard Forum",
      phases: [
        {
          id: "phase-keynote",
          stage: "keynote",
          title: "Keynote",
          purpose: "Frame the debate",
          execution_mode: "sequential",
          required_artifact: "discussion_frame",
          allow_dynamic_next: false,
        },
      ],
    },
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
  return {
    session: makeSession(),
    stage_events: [],
    qa_items: [],
    ...overrides,
  };
}

function makeStageEvent(id: string, seq: number): StageEvent {
  return {
    id,
    session_id: "sess-1",
    schema_version: PROTOCOL_SCHEMA_VERSION,
    seq,
    phase_id: "phase-keynote",
    stage: "keynote",
    speaker_id: "mod-1",
    speech_act: "frame",
    summary: `Summary ${seq}`,
    body: `Body ${seq}`,
    token_count: 10,
    timestamp: "2026-12-21T00:00:01Z",
  };
}

function makeWsMessage<T>(type: WsMessage["type"], payload: T): WsMessage<T> {
  return {
    type,
    session_id: "sess-1",
    schema_version: PROTOCOL_SCHEMA_VERSION,
    payload,
    timestamp: "2026-12-21T00:00:02Z",
  };
}

class MockWebSocket implements WebSocketLike {
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent<string>) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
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

describe("computeReconnectDelayMs", () => {
  it("applies bounded exponential backoff capped at 5000ms", () => {
    expect(computeReconnectDelayMs(0)).toBe(500);
    expect(computeReconnectDelayMs(1)).toBe(1000);
    expect(computeReconnectDelayMs(2)).toBe(2000);
    expect(computeReconnectDelayMs(3)).toBe(4000);
    expect(computeReconnectDelayMs(4)).toBe(5000);
    expect(computeReconnectDelayMs(10)).toBe(5000);
  });
});

describe("applyWsMessage", () => {
  it("replaces state on snapshot message", () => {
    const snap = makeSnapshot();
    const next = applyWsMessage(null, makeWsMessage("snapshot", snap));
    expect(next).toEqual(snap);
  });

  it("appends stage_event and deduplicates by id or seq", () => {
    const initial = makeSnapshot({
      stage_events: [makeStageEvent("evt-1", 1)],
    });

    const dupId = applyWsMessage(initial, makeWsMessage("stage_event", makeStageEvent("evt-1", 2)));
    expect(dupId?.stage_events).toHaveLength(1);

    const dupSeq = applyWsMessage(
      initial,
      makeWsMessage("stage_event", makeStageEvent("evt-2", 1)),
    );
    expect(dupSeq?.stage_events).toHaveLength(1);

    const added = applyWsMessage(initial, makeWsMessage("stage_event", makeStageEvent("evt-2", 2)));
    expect(added?.stage_events).toHaveLength(2);
    expect(added?.stage_events?.map((e) => e.seq)).toEqual([1, 2]);
  });

  it("updates session while retaining events and qa items", () => {
    const qa: QaBoardItem = {
      id: "qa-1",
      kind: "follow_up",
      prompt: "How do we audit models?",
      upvotes: 3,
    };
    const initial = makeSnapshot({
      stage_events: [makeStageEvent("evt-1", 1)],
      qa_items: [qa],
    });
    const updatedSession = makeSession({ status: "paused", current_stage: "panel" });

    const next = applyWsMessage(initial, makeWsMessage("session_update", updatedSession));
    expect(next?.session.status).toBe("paused");
    expect(next?.session.current_stage).toBe("panel");
    expect(next?.stage_events).toHaveLength(1);
    expect(next?.qa_items).toEqual([qa]);
  });

  it("upserts single qa_item and replaces list on qa_update", () => {
    const qa1: QaBoardItem = {
      id: "qa-1",
      kind: "follow_up",
      prompt: "Initial prompt",
      upvotes: 1,
    };
    const qa1Updated: QaBoardItem = { ...qa1, upvotes: 5 };
    const qa2: QaBoardItem = {
      id: "qa-2",
      kind: "deeper_question",
      prompt: "Second prompt",
      upvotes: 2,
    };

    const withFirst = applyWsMessage(makeSnapshot(), makeWsMessage("qa_update", qa1));
    expect(withFirst?.qa_items).toEqual([qa1]);

    const withUpdated = applyWsMessage(withFirst, makeWsMessage("qa_update", qa1Updated));
    expect(withUpdated?.qa_items).toEqual([qa1Updated]);

    const withSecond = applyWsMessage(withUpdated, makeWsMessage("qa_update", qa2));
    expect(withSecond?.qa_items).toHaveLength(2);

    const replaced = applyWsMessage(withSecond, makeWsMessage("qa_update", [qa2]));
    expect(replaced?.qa_items).toEqual([qa2]);

    const ignoredMalformed = applyWsMessage(
      replaced,
      makeWsMessage("qa_update", { qa_item_id: "qa-2", upvotes: 9 }),
    );
    expect(ignoredMalformed?.qa_items).toEqual([qa2]);
  });

  it("stores proceedings on both snapshot and session", () => {
    const proceedings: ForumProceedings = {
      id: "proc-1",
      session_id: "sess-1",
      schema_version: PROTOCOL_SCHEMA_VERSION,
      topic: "AI Safety Governance",
      frame: {
        id: "frame-1",
        session_id: "sess-1",
        schema_version: PROTOCOL_SCHEMA_VERSION,
        framed_by: "user",
        core_questions: ["What matters most?"],
        created_at: "2026-12-21T00:00:00Z",
      },
      created_at: "2026-12-21T00:05:00Z",
    };

    const next = applyWsMessage(makeSnapshot(), makeWsMessage("proceedings", proceedings));
    expect(next?.proceedings).toEqual(proceedings);
    expect(next?.session.proceedings).toEqual(proceedings);
  });
});

describe("SessionSyncClient", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("retains last snapshot on close, reconnects with backoff, and stops on dispose", () => {
    vi.useFakeTimers();
    const sockets: MockWebSocket[] = [];
    const states: SyncConnectionState[] = [];
    const snapshots: SessionSnapshot[] = [];

    const client = new SessionSyncClient({
      sessionId: "sess/1",
      baseUrl: "http://localhost:8080",
      webSocketFactory: (url) => {
        const ws = new MockWebSocket(url);
        sockets.push(ws);
        return ws;
      },
      onStateChange: (state) => states.push(state),
      onSnapshot: (snap) => snapshots.push(snap),
    });

    client.connect();
    expect(sockets).toHaveLength(1);
    expect(sockets[0].url).toBe("ws://localhost:8080/ws/sessions/sess%2F1");

    sockets[0].emitOpen();
    expect(states.at(-1)).toBe("connected");

    const snap = makeSnapshot();
    sockets[0].emitMessage(makeWsMessage("snapshot", snap));
    sockets[0].emitMessage(makeWsMessage("stage_event", makeStageEvent("evt-1", 1)));
    expect(client.getSnapshot()?.stage_events).toHaveLength(1);

    // Unexpected close retains last confirmed snapshot and triggers reconnecting.
    sockets[0].emitClose();
    expect(states.at(-1)).toBe("reconnecting");
    expect(client.getSnapshot()?.stage_events).toHaveLength(1);

    vi.advanceTimersByTime(499);
    expect(sockets).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(2);

    sockets[1].emitOpen();
    expect(states.at(-1)).toBe("connected");
    expect(snapshots.length).toBeGreaterThanOrEqual(2);

    // Dispose cancels pending reconnects and closes socket.
    client.dispose();
    expect(sockets[1].closed).toBe(true);
    expect(states.at(-1)).toBe("offline");

    vi.advanceTimersByTime(10000);
    expect(sockets).toHaveLength(2);
  });
});

describe("forumClient", () => {
  it("calls expected REST endpoints, methods, and JSON bodies", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify(makeSnapshot()), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const client = createForumClient({
      baseUrl: "http://localhost:8080/",
      fetchImpl: fetchMock,
    });

    await client.listPresets();
    expect(fetchMock).toHaveBeenLastCalledWith(
      "http://localhost:8080/api/presets",
      expect.objectContaining({ headers: expect.any(Headers) }),
    );

    await client.createSession({ topic: "Test Topic" });
    expect(fetchMock).toHaveBeenLastCalledWith(
      "http://localhost:8080/api/sessions",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ topic: "Test Topic" }),
      }),
    );

    await client.setControlMode("sess-1", "manual_intervention");
    expect(fetchMock).toHaveBeenLastCalledWith(
      "http://localhost:8080/api/sessions/sess-1/mode",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ control_mode: "manual_intervention" }),
      }),
    );

    await client.mergeQaItems("sess-1", "qa-target", "qa-src");
    expect(fetchMock).toHaveBeenLastCalledWith(
      "http://localhost:8080/api/sessions/sess-1/qa/qa-target/merge",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ source_qa_id: "qa-src" }),
      }),
    );

    await client.answerQaItem("sess-1", "qa-target", "speaker-1");
    expect(fetchMock).toHaveBeenLastCalledWith(
      "http://localhost:8080/api/sessions/sess-1/qa/qa-target/answer",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ speaker_id: "speaker-1" }),
      }),
    );
  });

  it("propagates JSON error messages and downloads markdown proceedings", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "session not found" }), {
          status: 404,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response("# Proceedings\n\nSummary", {
          status: 200,
          headers: { "content-type": "text/markdown" },
        }),
      );

    const client = createForumClient({ fetchImpl: fetchMock });

    await expect(client.getSnapshot("missing")).rejects.toThrow("session not found");
    const md = await client.getProceedingsMarkdown("sess-1");
    expect(md).toBe("# Proceedings\n\nSummary");
  });
});
