import { useCallback, useEffect, useState } from "react";
import type { ForumClient } from "./connection";
import type { Account, Analysis, Guest, Invite, PlanId } from "./protocol/account";
import { RequestError } from "./sync/request";

type PlanView = "open" | "blocked" | null;

/** 계정과 이용량. 이용량을 쓰는 동작 뒤에는 서버의 값을 다시 읽어, 화면이 따로 계산하지 않는다. */
export function useAccount(client: ForumClient, reportError: (err: unknown) => void) {
  const [account, setAccount] = useState<Account | null>(null);
  const [analyses, setAnalyses] = useState<Analysis[]>([]);
  const [planView, setPlanView] = useState<PlanView>(null);
  const [working, setWorking] = useState(false);

  const refresh = useCallback(
    () => client.getAccount().then(setAccount).catch(reportError),
    [client, reportError],
  );
  // 첫 방문에는 첫 화면 요청이 계정을 연다. 그 전에 다른 것을 물으면 계정이 하나 더 열린다(FORUM-006).
  const known = account !== null;
  useEffect(() => {
    if (known) client.listAnalyses().then(setAnalyses).catch(reportError);
  }, [client, known, reportError]);

  // 결제 탭에서 돌아오면 바뀐 이용권을 바로 보여 준다.
  const choosingPlan = planView !== null;
  useEffect(() => {
    if (!choosingPlan) return;
    const update = () => void refresh();
    window.addEventListener("focus", update);
    return () => window.removeEventListener("focus", update);
  }, [choosingPlan, refresh]);

  /** 이용량이 모자란 실패는 알림 대신 이어 갈 길을 보여 준다. */
  const explain = useCallback(
    (err: unknown) => {
      if (err instanceof RequestError && err.code === "allowance_spent") {
        setPlanView("blocked");
        void refresh();
      } else reportError(err);
    },
    [refresh, reportError],
  );

  const listGuests = useCallback(
    (sessionId: string): Promise<Guest[]> => client.listGuests(sessionId),
    [client],
  );

  const attempt = async <T>(call: () => Promise<T>): Promise<T | null> => {
    setWorking(true);
    try {
      return await call();
    } catch (err) {
      explain(err);
      return null;
    } finally {
      setWorking(false);
    }
  };
  /** 결제사 화면은 새 탭에서 연다. 하던 화면과 적던 글이 그대로 남는다. */
  const visit = async (call: () => Promise<{ url: string }>) => {
    const tab = window.open("", "_blank"); // 누른 순간에 열어야 브라우저가 막지 않는다.
    if (tab) tab.opener = null;
    const page = await attempt(call);
    if (!page) tab?.close();
    else if (tab) tab.location.href = page.url;
    else window.location.assign(page.url);
  };

  return {
    account,
    analyses,
    planView,
    working,
    applyAccount: setAccount,
    refresh,
    explain,
    openPlans: (blocked: boolean) => setPlanView(blocked ? "blocked" : "open"),
    closePlans: () => setPlanView(null),
    analyze: (topic: string) =>
      attempt(async () => {
        const made = await client.createAnalysis(topic);
        setAnalyses((prev) => [made, ...prev]);
        void refresh();
        return made;
      }),
    buy: (plan: PlanId) => visit(() => client.checkout(plan)),
    manage: () => visit(() => client.openPortal()),
    makeKey: () => attempt(async () => (await client.createAccountKey()).key),
    restore: async (key: string) => {
      const opened = await attempt(() => client.restoreAccount(key));
      if (opened) window.location.assign("/");
      return opened !== null;
    },
    signOut: async () => {
      if ((await attempt(client.signOut)) !== null) window.location.assign("/");
    },
    invite: (sessionId: string): Promise<Invite | null> =>
      attempt(() => client.inviteGuest(sessionId)),
    listGuests,
  };
}
