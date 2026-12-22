import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ForumConnection } from "./connection";
import type { ForumPreset, ForumSession, SessionSnapshot } from "./protocol/forum";
import { createSessionActions } from "./sessionActions";
import { formatKoreanError } from "./sessionErrors";
import { SessionSyncClient, type SyncConnectionState } from "./sync/wsClient";

const NOTICE_MS = 6000;

/** connect는 앱이 사는 동안 바뀌지 않는 함수여야 한다. */
export function useForumSession(connect: () => ForumConnection) {
  const { client, openSocket, address } = useMemo(connect, [connect]);
  const [presets, setPresets] = useState<ForumPreset[]>([]);
  const [sessions, setSessions] = useState<ForumSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<SessionSnapshot | null>(null);
  const [syncState, setSyncState] = useState<SyncConnectionState>("offline");
  const [pending, setPending] = useState(0);
  /** 연사의 발언을 기다리는 요청 수. 다른 요청을 기다리는 것과 구분해 알린다. */
  const [speaking, setSpeaking] = useState(0);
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

  const open = useCallback(
    (id: string) => {
      setActiveSessionId(id);
      address.write(id, "push");
    },
    [address],
  );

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
        const requested = address.read();
        const first = loadedSessions.find((item) => item.id === requested) ?? loadedSessions[0];
        if (!first) return;
        setActiveSessionId(first.id);
        address.write(first.id, "replace");
      })
      .catch((err) => !cancelled && reportError(err))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [address, client, reportError]);

  useEffect(() => {
    const onPopState = () => {
      const requested = address.read();
      setActiveSessionId(requested ?? latest.current.sessions[0]?.id ?? null);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [address]);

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
      webSocketFactory: openSocket,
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
  }, [activeSessionId, accept, client, openSocket, reportError]);

  const actions = useMemo(
    () =>
      createSessionActions({
        client,
        sync,
        confirmedTone,
        latest,
        setPending,
        setSpeaking,
        setNotice,
        setToneLevel,
        accept,
        open,
        reportError,
      }),
    [accept, client, open, reportError],
  );

  return {
    presets,
    sessions,
    activeSessionId,
    snapshot: snapshot?.session.id === activeSessionId ? snapshot : null,
    syncState,
    busy: pending > 0,
    speaking: speaking > 0,
    loading,
    notice,
    toneLevel,
    dismissNotice: useCallback(() => setNotice(null), []),
    selectSession: open,
    ...actions,
  };
}
