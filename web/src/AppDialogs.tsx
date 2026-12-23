import { lazy, Suspense } from "react";
import type { ForumProceedings, VenueTheme } from "./protocol/forum";
import { mcpAddress } from "./sessionUrl";
import type { useForumSession } from "./useForumSession";

export const loadCreator = () => import("./hud/SessionCreatorModal");
const SessionCreatorModal = lazy(() =>
  loadCreator().then((m) => ({ default: m.SessionCreatorModal })),
);
const ProceedingsModal = lazy(() =>
  import("./hud/ProceedingsModal").then((m) => ({ default: m.ProceedingsModal })),
);
const PlanDialog = lazy(() => import("./hud/PlanDialog").then((m) => ({ default: m.PlanDialog })));
const renderPreview = (venue: VenueTheme) =>
  import("./stage/preview").then((m) => m.renderVenuePreview(venue));

interface AppDialogsProps {
  forum: ReturnType<typeof useForumSession>;
  open: "creator" | "proceedings" | null;
  proceedings: ForumProceedings | null;
  onClose: () => void;
}

/** 앱의 창들. 이용량 안내는 하던 창 위에 떠서, 닫으면 적던 내용으로 돌아간다. */
export function AppDialogs({ forum, open, proceedings, onClose }: AppDialogsProps) {
  const { account: billing } = forum;
  return (
    <>
      <Suspense fallback={null}>
        {open === "creator" ? (
          <SessionCreatorModal
            key={String(billing.account?.hosted)}
            presets={forum.presets}
            account={billing.account}
            analyses={billing.analyses}
            busy={forum.busy || billing.working}
            renderPreview={renderPreview}
            onClose={onClose}
            onCreate={forum.createSession}
            onAnalyze={billing.analyze}
            onOpenPlans={billing.openPlans}
          />
        ) : null}
        {open === "proceedings" && proceedings ? (
          <ProceedingsModal
            proceedings={proceedings}
            onClose={onClose}
            onDownloadMarkdown={forum.downloadMarkdown}
            onStartSpinOff={(topic) => {
              onClose();
              void forum.spinOff(topic);
            }}
          />
        ) : null}
      </Suspense>
      <Suspense fallback={null}>
        {billing.planView && billing.account ? (
          <PlanDialog
            account={billing.account}
            blocked={billing.planView === "blocked"}
            mcpUrl={mcpAddress()}
            busy={billing.working}
            onClose={billing.closePlans}
            onBuy={billing.buy}
            onManage={billing.manage}
            onMakeKey={billing.makeKey}
            onRestore={billing.restore}
            onSignOut={billing.signOut}
          />
        ) : null}
      </Suspense>
    </>
  );
}
