import { lazy, Suspense } from "react";
import { loginHref } from "./screens";
import { mcpAddress } from "./sessionUrl";
import type { useAccount } from "./useAccount";

const PlanDialog = lazy(() => import("./hud/PlanDialog").then((m) => ({ default: m.PlanDialog })));

/** 이용량 안내. 하던 창 위에 떠서, 닫으면 적던 내용으로 돌아간다. */
export function Plans({ billing }: { billing: ReturnType<typeof useAccount> }) {
  if (!billing.planView || !billing.account) return null;
  return (
    <Suspense fallback={null}>
      <PlanDialog
        account={billing.account}
        blocked={billing.planView === "blocked"}
        mcpUrl={mcpAddress()}
        accountHref={loginHref()}
        busy={billing.working}
        onClose={billing.closePlans}
        onBuy={billing.buy}
        onManage={billing.manage}
      />
    </Suspense>
  );
}
