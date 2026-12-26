import { useCallback, useEffect, useState } from "react";
import { createForum } from "./createForum";
import type { Analysis } from "./protocol/account";
import type { Home, Space } from "./protocol/home";
import type { NewForum } from "./protocol/newForum";
import { formatKoreanError } from "./sessionErrors";
import type { HomeClient } from "./sync/homeClient";
import { useAccount } from "./useAccount";
import { useNotice } from "./useNotice";

/** 로비가 바깥과 닿는 자리. 스토리는 이것만 바꾼다. */
export interface LobbyConnection {
  client: HomeClient;
  /** HTML이 미리 물어 둔 첫 값. */
  boot: Promise<Home | null>;
  go: (href: string) => void;
}

const isSame = (a: Space) => (b: Space) => a.id === b.id && a.kind === b.kind;

export function useLobby({ client, boot }: LobbyConnection) {
  const { notice, setNotice, report } = useNotice();
  const billing = useAccount(client, report);
  const { applyAccount } = billing;
  const [home, setHome] = useState<Home | null>(null);
  /** 목록을 한 번도 받지 못한 이유. 받은 적이 있으면 그 목록을 그대로 둔다. */
  const [failure, setFailure] = useState<string | null>(null);

  const accept = useCallback(
    (next: Home) => {
      setHome(next);
      setFailure(null);
      applyAccount(next.account);
    },
    [applyAccount],
  );
  const load = useCallback(
    () => client.getHome().then(accept, (err) => setFailure(formatKoreanError(err))),
    [accept, client],
  );

  useEffect(() => {
    void boot.then((first) => (first ? accept(first) : load()));
  }, [accept, boot, load]);

  const { account } = billing;
  /** PC의 AI가 답할 수 있는지 다시 묻는다. 이미 묻는 중이면 서버가 그 답을 함께 준다. */
  const checkPc = useCallback(async () => {
    if (!account) return;
    const { pc } = await client.checkPc();
    applyAccount({ ...account, pc });
  }, [account, applyAccount, client]);
  /** 기다리는 동안 되풀이하므로, 한 번 실패해도 알리지 않는다. */
  const refreshAis = async () => {
    const ais = await client.listAis().catch(() => null);
    if (account && ais) applyAccount({ ...account, ais });
  };
  /** 내 AI를 바꾼 뒤에는 서버의 목록을 다시 읽는다. */
  const withAis = async <T>(call: () => Promise<T>): Promise<T | null> => {
    const done = await billing.attempt(call);
    if (done !== null) await refreshAis();
    return done;
  };
  const unknown = account?.pc?.some((ai) => ai.checking) ?? false;
  // biome-ignore lint/correctness/useExhaustiveDependencies: 모르는 것이 생겼을 때 한 번만 묻는다.
  useEffect(() => {
    if (unknown) void checkPc().catch(report);
  }, [unknown]);

  // 다른 화면이나 다른 탭에서 돌아오면 그 사이 바뀐 순서와 내 차례를 다시 읽는다.
  useEffect(() => {
    const update = () => {
      if (document.visibilityState === "visible") void load();
    };
    const restored = (event: PageTransitionEvent) => event.persisted && update();
    document.addEventListener("visibilitychange", update);
    window.addEventListener("pageshow", restored);
    return () => {
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("pageshow", restored);
    };
  }, [load]);

  return {
    home,
    failure,
    billing,
    notice,
    dismissNotice: () => setNotice(null),
    reload: load,
    checkPc: () => billing.attempt(checkPc),
    remove: async (space: Space): Promise<boolean> => {
      const done = await billing.attempt(() => client.remove(space));
      if (done === null) return false;
      setHome(
        (prev) => prev && { ...prev, spaces: prev.spaces.filter((item) => !isSame(space)(item)) },
      );
      return true;
    },
    openAnalysis: (id: string) =>
      billing.attempt(async () => (await client.listAnalyses()).find((item) => item.id === id)),
    analyze: async (topic: string): Promise<Analysis | null> => {
      const made = await billing.attempt(() => client.createAnalysis(topic));
      if (made) void load();
      return made;
    },
    /** 연 방의 번호. */
    begin: async (question: string, ais: readonly string[], to?: string): Promise<string | null> =>
      (await billing.attempt(() => client.begin(question, ais, to)))?.id ?? null,
    refreshAis,
    connectAi: (name: string, app: string) => withAis(() => client.connectAi(name, app)),
    renewAi: (id: string) => withAis(() => client.renewAi(id)),
    disconnectAi: async (id: string) => (await withAis(() => client.disconnectAi(id))) !== null,
    /** 만든 포럼의 번호. */
    create: (input: NewForum): Promise<string | null> =>
      billing.attempt(() => createForum(client, input)),
  };
}
