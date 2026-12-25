import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { AccountLink } from "./hud/AccountLink";
import type { FirstDraft } from "./hud/ForumForm";
import { Notice } from "./hud/Notice";
import { AskHero } from "./lobby/AskHero";
import { RemoveDialog } from "./lobby/RemoveDialog";
import { SpaceList } from "./lobby/SpaceList";
import { Plans } from "./Plans";
import { takePreloaded } from "./preloaded";
import type { Analysis } from "./protocol/account";
import type { Home, Space } from "./protocol/home";
import { forumHref, NEW, roomHref } from "./screens";
import { createHomeClient } from "./sync/homeClient";
import { AppBar } from "./ui/AppBar";
import { type LobbyConnection, useLobby } from "./useLobby";
import { useTitle } from "./useTitle";

const loadCreator = () => import("./hud/SessionCreatorModal");
const SessionCreatorModal = lazy(() =>
  loadCreator().then((m) => ({ default: m.SessionCreatorModal })),
);
const DecisionDialog = lazy(() =>
  import("./hud/DecisionDialog").then((m) => ({ default: m.DecisionDialog })),
);

const connectToLobby = (): LobbyConnection => ({
  client: createHomeClient(),
  boot: takePreloaded<Home>(),
  go: (href) => window.location.assign(href),
});

type Open =
  | { kind: "creator"; first: FirstDraft }
  | { kind: "remove"; space: Space }
  | { kind: "analysis"; analysis: Analysis }
  | null;

const hrefOf = ({ kind, id }: Space) =>
  kind === "forum" ? forumHref(id) : kind === "room" ? roomHref(id) : undefined;

/** connect는 화면이 사는 동안 바뀌지 않는 함수여야 한다. */
export function LobbyApp({ connect = connectToLobby }: { connect?: () => LobbyConnection }) {
  const connection = useMemo(connect, [connect]);
  const lobby = useLobby(connection);
  const { home, billing } = lobby;
  const { account } = billing;
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  const spaces = home?.spaces ?? [];
  const waiting = spaces.reduce((sum, { yours = 0 }) => sum + yours, 0);
  const now = useMemo(() => (home ? Date.now() : 0), [home]);
  useTitle("", waiting);
  // 첫 화면을 그린 뒤 미리 받아, 적고 나면 창이 바로 열린다.
  useEffect(() => {
    if (home) void loadCreator();
  }, [home]);

  return (
    <div className="relative isolate min-h-dvh">
      <div className="ambient lobby-glow" />
      <AppBar
        width="max-w-6xl"
        actions={
          <>
            {account ? (
              <button
                type="button"
                onClick={() => billing.openPlans(false)}
                className="btn btn-plain tabular-nums"
              >
                {account.hosted ? `남은 이용량 ${account.allowance.left}` : "이용 방법"}
              </button>
            ) : null}
            <AccountLink account={account} />
          </>
        }
      />
      {lobby.notice ? <Notice message={lobby.notice} onClose={lobby.dismissNotice} /> : null}
      <main className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <AskHero
          starters={home?.starters ?? []}
          autoFocus={window.location.hash === NEW}
          onAsk={(first) => setOpen({ kind: "creator", first })}
        />
        {home ? (
          <SpaceList
            spaces={spaces}
            now={now}
            hrefOf={hrefOf}
            newRoomHref={
              spaces.some(({ kind }) => kind === "room") ? `${roomHref()}${NEW}` : roomHref()
            }
            onOpen={({ id }) =>
              void lobby
                .openAnalysis(id)
                .then((analysis) => analysis && setOpen({ kind: "analysis", analysis }))
            }
            onRemove={(space) => setOpen({ kind: "remove", space })}
          />
        ) : lobby.failure ? (
          <section role="alert" className="card flex flex-col items-center gap-3 py-10 text-center">
            <h2 className="title">목록을 불러오지 못했습니다</h2>
            <p className="text-sm text-muted">{lobby.failure}</p>
            <button type="button" onClick={() => void lobby.reload()} className="btn">
              다시 시도
            </button>
          </section>
        ) : null}
      </main>

      <Suspense fallback={null}>
        {open?.kind === "creator" && account ? (
          <SessionCreatorModal
            first={open.first}
            account={account}
            busy={billing.working}
            onClose={close}
            onCreate={async (input) => {
              const id = await lobby.create(input);
              if (id) connection.go(forumHref(id));
            }}
            onAnalyze={lobby.analyze}
            onOpenPlans={billing.openPlans}
          />
        ) : null}
        {open?.kind === "analysis" ? (
          <DecisionDialog decision={open.analysis.decision} onClose={close} />
        ) : null}
      </Suspense>
      {open?.kind === "remove" ? (
        <RemoveDialog
          space={open.space}
          busy={billing.working}
          onRemove={() => void lobby.remove(open.space).then((done) => done && close())}
          onClose={close}
        />
      ) : null}
      <Plans billing={billing} />
    </div>
  );
}
