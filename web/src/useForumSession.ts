import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ForumConnection } from "./connection";
import type { Guest, Invite } from "./protocol/account";
import type { SessionSnapshot } from "./protocol/forum";
import { type ForumSpace, forumSpace } from "./protocol/home";
import { createSessionActions } from "./sessionActions";
import type { SyncConnectionState } from "./sync/liveSocket";
import { mergeSnapshot } from "./sync/snapshot";
import { SessionSyncClient } from "./sync/wsClient";
import { useAccount } from "./useAccount";
import { useNotice } from "./useNotice";

export function useForumSession({ client, openSocket, boot, address }: ForumConnection) {
  const [sessions, setSessions] = useState<ForumSpace[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<SessionSnapshot | null>(null);
  const [syncState, setSyncState] = useState<SyncConnectionState>("offline");
  const [pending, setPending] = useState(0);
  /** 연사의 발언을 기다리는 요청 수. 다른 요청을 기다리는 것과 구분해 알린다. */
  const [speaking, setSpeaking] = useState(0);
  const [answeringId, setAnsweringId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  /** 지워졌거나 잘못된 주소로 들어왔다. */
  const [missing, setMissing] = useState(false);
  const { notice, setNotice, report } = useNotice();
  const [toneLevel, setToneLevel] = useState(0);

  const sync = useRef<SessionSyncClient | null>(null);
  const bootRef = useRef(boot);
  const bootSnapshotRef = useRef<SessionSnapshot | null>(null);
  const confirmedTone = useRef(0);
  /** 콜백이 렌더마다 바뀌지 않도록 최신 값을 여기서 읽는다. */
  const latest = useRef({ sessionId: activeSessionId, snapshot, sessions });
  latest.current = { sessionId: activeSessionId, snapshot, sessions };

  const account = useAccount(client, report);
  const { applyAccount, explain: reportError, refresh: refreshAccount } = account;

  const accept = useCallback((next: SessionSnapshot) => {
    setSnapshot((prev) => mergeSnapshot(prev, next));
    setSessions((prev) => {
      const index = prev.findIndex((item) => item.id === next.session.id);
      if (index === -1) return prev; // 주소로 들어와 구경하는 남의 포럼은 내 목록에 넣지 않는다.
      return prev.with(index, forumSpace(next.session));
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
    let cancelled = false;
    const requested = address.read();
    const preloaded = bootRef.current;
    bootRef.current = undefined;
    // 미리 요청한 값이 없거나 실패하면 같은 경로를 직접 한 번 부른다.
    const load = (preloaded ?? Promise.resolve(null)).then(
      (data) => data ?? client.getBoot(requested),
    );
    load
      .then((data) => {
        if (cancelled) return;
        applyAccount(data.account);
        setSessions(data.sessions);
        const first = requested ?? data.sessions[0]?.id;
        if (!first) return;
        if (!data.snapshot) return setMissing(true);
        bootSnapshotRef.current = data.snapshot;
        accept(data.snapshot);
        setActiveSessionId(first);
        address.write(first, "replace");
      })
      .catch((err) => !cancelled && reportError(err))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [accept, address, applyAccount, client, reportError]);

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
    const initial = bootSnapshotRef.current;
    if (initial && initial.session.id === activeSessionId) {
      bootSnapshotRef.current = null;
      live.applySnapshot(initial);
    }
    sync.current = live;
    live.connect();
    return () => {
      sync.current = null;
      live.dispose();
    };
  }, [activeSessionId, accept, client, openSocket, reportError]);

  /** 이용량은 포럼이 처음 시작될 때 줄어든다. */
  const started = snapshot?.session.status !== "draft";
  // biome-ignore lint/correctness/useExhaustiveDependencies: 시작한 순간에만 다시 읽는다.
  useEffect(() => {
    if (activeSessionId && started) void refreshAccount();
  }, [activeSessionId, started]);

  const enter = useCallback(
    (next: SessionSnapshot) => {
      setSessions((prev) => [forumSpace(next.session), ...prev]);
      accept(next);
      open(next.session.id);
    },
    [accept, open],
  );
  const actions = useMemo(
    () =>
      createSessionActions({
        client,
        sync,
        confirmedTone,
        latest,
        setPending,
        setSpeaking,
        setAnsweringId,
        setNotice,
        setToneLevel,
        enter,
        reportError,
      }),
    [client, enter, reportError, setNotice],
  );

  return {
    account,
    /** 내가 연 포럼만 진행하고 바꿀 수 있다. */
    mine: sessions.some((item) => item.id === activeSessionId),
    sessions,
    activeSessionId,
    snapshot: snapshot?.session.id === activeSessionId ? snapshot : null,
    syncState,
    busy: pending > 0,
    speaking: speaking > 0,
    answeringId,
    loading,
    missing,
    notice,
    toneLevel,
    dismissNotice: useCallback(() => setNotice(null), [setNotice]),
    selectSession: open,
    invite: (sessionId: string): Promise<Invite | null> =>
      account.attempt(() => client.inviteGuest(sessionId)),
    listGuests: useCallback(
      (sessionId: string): Promise<Guest[]> => client.listGuests(sessionId),
      [client],
    ),
    ...actions,
  };
}
