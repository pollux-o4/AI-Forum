import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ContributionKind,
  ControlMode,
  ForumPreset,
  ForumSession,
  ForumStage,
  InterventionKind,
  Participant,
  QaBoardItem,
  QuestionKind,
  SessionSnapshot,
  StageCommand,
  VenueTheme,
} from "./protocol/forum";
import { createForumClient } from "./sync/forumClient";
import { SessionSyncClient, type SyncConnectionState } from "./sync/wsClient";

interface NewForum {
  topic: string;
  presetId?: string;
  venueTheme: VenueTheme;
  participants: Participant[];
}

const NOTICE_MS = 6000;

/**
 * TWIN-002: Maps a stage drag/drop command into the server intervention payload.
 */
export function toIntervention(command: StageCommand): {
  kind: InterventionKind;
  target_id: string;
  payload?: Record<string, unknown>;
} {
  switch (command.kind) {
    case "give_floor":
      return {
        kind: "select_speaker",
        target_id: command.actorId,
      };
    case "rebut":
      return {
        kind: "direct_rebuttal",
        target_id: command.actorId,
        payload: { opponent_id: command.opponentId },
      };
  }
}

const ERROR_NOTICES: readonly (readonly [RegExp, string])[] = [
  [/[가-힣]/, ""],
  [/websocket/i, "실시간 연결이 잠시 불안정합니다. 자동으로 다시 연결합니다."],
  [/not found|404/i, "요청한 포럼이나 항목을 찾을 수 없습니다."],
  [/fetch|network/i, "서버에 연결할 수 없습니다. 네트워크 상태를 확인해 주세요."],
  [/completed/i, "이미 끝난 포럼입니다."],
  [/invalid|required|400/i, "입력 내용을 다시 확인해 주세요."],
];

/** 서버 오류를 사용자가 이해할 수 있는 한국어 안내로 바꾼다. */
export function formatKoreanError(err: unknown): string {
  const raw = (err instanceof Error ? err.message : String(err ?? "")).trim();
  const match = ERROR_NOTICES.find(([pattern]) => pattern.test(raw));
  if (!match) return "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";
  return match[1] || raw;
}

function parseSessionIdFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/session\/([^/]+)\/?$/);
  if (!match) {
    return null;
  }
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

function updateUrlSession(sessionId: string | null, mode: "replace" | "push" = "replace"): void {
  if (typeof window === "undefined") {
    return;
  }
  const targetPath = sessionId ? `/session/${encodeURIComponent(sessionId)}` : "/";
  if (window.location.pathname === targetPath) {
    return;
  }
  if (mode === "push") {
    window.history.pushState(null, "", targetPath);
  } else {
    window.history.replaceState(null, "", targetPath);
  }
}

type ForumClient = ReturnType<typeof createForumClient>;

function saveMarkdown(sessionId: string, markdown: string): void {
  const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `ai-forum-${sessionId}.md`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function useForumSession() {
  const client = useMemo<ForumClient>(() => createForumClient(), []);
  const [presets, setPresets] = useState<ForumPreset[]>([]);
  const [sessions, setSessions] = useState<ForumSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<SessionSnapshot | null>(null);
  const [syncState, setSyncState] = useState<SyncConnectionState>("offline");
  const [pending, setPending] = useState(0);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [toneLevel, setToneLevel] = useState(0);

  const sync = useRef<SessionSyncClient | null>(null);
  const confirmedTone = useRef(0);
  /** 콜백이 렌더마다 바뀌지 않도록 최신 값을 여기서 읽는다. */
  const latest = useRef({ sessionId: activeSessionId, snapshot, sessions });
  latest.current = { sessionId: activeSessionId, snapshot, sessions };

  const reportError = useCallback((err: unknown) => setNotice(formatKoreanError(err)), []);

  const accept = useCallback((next: SessionSnapshot) => {
    setSnapshot(next);
    setSessions((prev) => {
      const index = prev.findIndex((item) => item.id === next.session.id);
      if (index === -1) return [next.session, ...prev];
      return prev[index] === next.session ? prev : prev.with(index, next.session);
    });
  }, []);

  const open = useCallback((id: string) => {
    setActiveSessionId(id);
    updateUrlSession(id, "push");
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([client.listPresets(), client.listSessions()])
      .then(([loadedPresets, loadedSessions]) => {
        if (cancelled) return;
        setPresets(loadedPresets);
        setSessions(loadedSessions);
        const requested = parseSessionIdFromPath(window.location.pathname);
        const first = loadedSessions.find((item) => item.id === requested) ?? loadedSessions[0];
        if (!first) return;
        setActiveSessionId(first.id);
        updateUrlSession(first.id, "replace");
      })
      .catch((err) => !cancelled && reportError(err))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [client, reportError]);

  useEffect(() => {
    const onPopState = () => {
      const requested = parseSessionIdFromPath(window.location.pathname);
      setActiveSessionId(requested ?? latest.current.sessions[0]?.id ?? null);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // 첫 상태는 WebSocket 스냅샷 하나로 받고, 그 전에 끊긴 경우에만 REST로 한 번 가져온다.
  useEffect(() => {
    confirmedTone.current = 0;
    setToneLevel(0);
    if (!activeSessionId) {
      setSnapshot(null);
      return;
    }
    let needsFallback = true;
    const live = new SessionSyncClient({
      sessionId: activeSessionId,
      onSnapshot: accept,
      onStateChange: (state) => {
        setSyncState(state);
        if (state !== "reconnecting" || live.getSnapshot() || !needsFallback) return;
        needsFallback = false;
        client
          .getSnapshot(activeSessionId)
          .then((initial) => sync.current === live && live.applySnapshot(initial))
          .catch((err) => {
            if (sync.current !== live) return;
            needsFallback = true;
            reportError(err);
          });
      },
      onError: reportError,
    });
    sync.current = live;
    live.connect();
    return () => {
      sync.current = null;
      live.dispose();
    };
  }, [activeSessionId, accept, client, reportError]);

  const actions = useMemo(() => {
    /** 서버를 부르는 모든 동작이 지나는 길: 진행 표시, 오류 안내, 결과 반영을 한 곳에서 한다. */
    async function run<T>(
      call: (sessionId: string) => Promise<T>,
      apply?: (result: T) => void,
      quiet = false,
    ): Promise<boolean> {
      const { sessionId } = latest.current;
      if (!sessionId) return false;
      if (!quiet) setPending((n) => n + 1);
      try {
        const result = await call(sessionId);
        // 기다리는 동안 다른 포럼으로 옮겼으면 그 화면에 섞지 않는다.
        if (latest.current.sessionId === sessionId) apply?.(result);
        return true;
      } catch (err) {
        if (latest.current.sessionId === sessionId) reportError(err);
        return false;
      } finally {
        if (!quiet) setPending((n) => n - 1);
      }
    }
    const toSnapshot = (next: SessionSnapshot) => sync.current?.applySnapshot(next);
    /** 이어지는 요청이 실패해도 이미 반영된 서버 상태는 화면에 남긴다. */
    const thenStep = (sessionId: string, next: SessionSnapshot) => {
      if (latest.current.sessionId === sessionId) toSnapshot(next);
      return client.stepSession(sessionId);
    };
    const toBoard = (item: QaBoardItem) => sync.current?.applyQaItem(item);
    const enter = (next: SessionSnapshot) => {
      accept(next);
      open(next.session.id);
    };
    const act = async (
      call: (sessionId: string) => Promise<SessionSnapshot>,
      quiet = false,
    ): Promise<boolean> => run(call, toSnapshot, quiet);
    const ask = async (
      call: (sessionId: string) => Promise<QaBoardItem>,
      quiet = false,
    ): Promise<void> => {
      await run(call, toBoard, quiet);
    };

    return {
      async createSession(input: NewForum): Promise<boolean> {
        setPending((n) => n + 1);
        try {
          enter(
            await client.createSession({
              preset_id: input.presetId,
              topic: input.topic,
              venue_theme: input.venueTheme,
              participants: input.participants,
            }),
          );
          return true;
        } catch (err) {
          reportError(err);
          return false;
        } finally {
          setPending((n) => n - 1);
        }
      },
      /** 직접 진행 방식이면 첫 발언까지 이어서, 누른 결과가 바로 무대에 보이게 한다. */
      start: () =>
        act(async (id) => {
          const started = await client.startSession(id);
          const manual = started.session.control_mode === "manual_intervention";
          return manual ? thenStep(id, started) : started;
        }),
      nextTurn: () => act((id) => client.stepSession(id)),
      togglePause: () =>
        act((id) => {
          const paused = latest.current.snapshot?.session.status === "paused";
          return client.sendIntervention(id, { kind: paused ? "resume" : "pause" });
        }),
      setMode: (mode: ControlMode) => act((id) => client.setControlMode(id, mode)),

      /** 서버는 논조를 현재 값에 더하므로, 마지막으로 확정한 값과의 차이만 보낸다. */
      async setTone(level: number): Promise<void> {
        const delta = level - confirmedTone.current;
        if (delta === 0) return;
        const { sessionId } = latest.current;
        confirmedTone.current = level;
        setToneLevel(level);
        const ok = await run(
          (id) => client.sendIntervention(id, { kind: "adjust_tone", tone_offset: delta }),
          toSnapshot,
          true,
        );
        if (!ok && latest.current.sessionId === sessionId) {
          confirmedTone.current -= delta;
          setToneLevel(confirmedTone.current);
        }
      },

      async direct(command: StageCommand): Promise<void> {
        const session = latest.current.snapshot?.session;
        if (!session) return;
        if (session.status === "completed") {
          setNotice("이미 끝난 포럼입니다.");
          return;
        }
        const speaksNow =
          session.status !== "paused" && session.control_mode === "manual_intervention";
        const sent = await act(async (id) => {
          const next = await client.sendIntervention(id, toIntervention(command));
          return speaksNow ? thenStep(id, next) : next;
        });
        if (sent && session.status === "paused") {
          setNotice("일시정지 중입니다. 재개하면 바로 발언합니다.");
        }
      },

      intervene: (kind: InterventionKind, content?: string) =>
        act((id) => client.sendIntervention(id, { kind, content })),
      insertPhase: (stage: ForumStage, title: string) =>
        act((id) =>
          client.sendIntervention(id, {
            kind: "insert_phase",
            content: title,
            payload: {
              stage,
              title,
              purpose: "사회자 동적 삽입 단계",
              execution_mode: "interactive_debate",
              required_artifact: "debate_positions",
              allow_dynamic_next: true,
            },
          }),
        ),

      submitQuestion: (input: { kind: QuestionKind; prompt: string; issueId?: string }) =>
        ask((id) =>
          client.submitQaItem(id, {
            kind: input.kind,
            prompt: input.prompt,
            issue_id: input.issueId,
          }),
        ),
      addContribution: (itemId: string, input: { kind: ContributionKind; body: string }) =>
        ask((id) => client.addQaContribution(id, itemId, input)),
      upvote: (itemId: string) => ask((id) => client.upvoteQaItem(id, itemId, { delta: 1 }), true),
      merge: (targetId: string, sourceId: string) =>
        ask((id) => client.mergeQaItems(id, targetId, sourceId)),
      defer: (itemId: string) => ask((id) => client.deferQaItem(id, itemId)),
      requestAnswer: (itemId: string) => ask((id) => client.answerQaItem(id, itemId)),

      async downloadMarkdown(): Promise<void> {
        await run(
          async (id) => saveMarkdown(id, await client.getProceedingsMarkdown(id)),
          undefined,
          true,
        );
      },
      async spinOff(seedTopic: string): Promise<void> {
        await run((id) => client.createSpinOff(id, seedTopic), enter);
      },
    };
  }, [accept, client, open, reportError]);

  return {
    presets,
    sessions,
    activeSessionId,
    snapshot: snapshot?.session.id === activeSessionId ? snapshot : null,
    syncState,
    busy: pending > 0,
    loading,
    notice,
    toneLevel,
    dismissNotice: useCallback(() => setNotice(null), []),
    selectSession: open,
    ...actions,
  };
}
