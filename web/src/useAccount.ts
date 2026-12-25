import { useCallback, useEffect, useState } from "react";
import type { Account, PlanId } from "./protocol/account";
import type { AccountClient } from "./sync/accountClient";
import { RequestError } from "./sync/request";
import { useAttempt } from "./useAttempt";

type PlanView = "open" | "blocked" | null;

/** 계정과 이용량. 이용량을 쓰는 동작 뒤에는 서버의 값을 다시 읽어, 화면이 따로 계산하지 않는다. */
export function useAccount(client: AccountClient, reportError: (err: unknown) => void) {
  const [account, setAccount] = useState<Account | null>(null);
  const [planView, setPlanView] = useState<PlanView>(null);

  const refresh = useCallback(
    () => client.getAccount().then(setAccount).catch(reportError),
    [client, reportError],
  );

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

  const [working, attempt] = useAttempt(explain);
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
    planView,
    working,
    applyAccount: setAccount,
    refresh,
    explain,
    attempt,
    openPlans: (blocked: boolean) => setPlanView(blocked ? "blocked" : "open"),
    closePlans: () => setPlanView(null),
    buy: (plan: PlanId) => visit(() => client.checkout(plan)),
    manage: () => visit(() => client.openPortal()),
  };
}
