import { useEffect, useMemo, useState } from "react";
import { findDoor } from "./ais/door";
import { AccountLink } from "./hud/AccountLink";
import { Notice } from "./hud/Notice";
import { later } from "./later";
import { AskHero } from "./lobby/AskHero";
import { GuestPicker } from "./lobby/GuestPicker";
import { FORUM_WORDS, PC_STARTERS, PC_WORDS } from "./lobby/heroWords";
import { PcStatus } from "./lobby/PcStatus";
import { SpaceList } from "./lobby/SpaceList";
import { Plans } from "./Plans";
import { takePreloaded } from "./preloaded";
import { type Account, type Analysis, describeCost } from "./protocol/account";
import { calledIn } from "./protocol/calls";
import type { Home, Space } from "./protocol/home";
import { type FirstDraft, newForum } from "./protocol/newForum";
import { forumHref, NEW, roomHref } from "./screens";
import { createHomeClient } from "./sync/homeClient";
import { AppBar } from "./ui/AppBar";
import { useGuests } from "./useGuests";
import { type LobbyConnection, useLobby } from "./useLobby";
import { useTitle } from "./useTitle";

const loadDialogs = () => import("./lobby/dialogs");
const SessionCreatorModal = later(() => loadDialogs().then((m) => m.SessionCreatorModal));
const DecisionDialog = later(() => loadDialogs().then((m) => m.DecisionDialog));
const MyAisDialog = later(() => loadDialogs().then((m) => m.MyAisDialog));
const RemoveDialog = later(() => loadDialogs().then((m) => m.RemoveDialog));

const connectToLobby = (): LobbyConnection => ({
  client: createHomeClient(),
  boot: takePreloaded<Home>(),
  go: (href) => window.location.assign(href),
});

type Open =
  | { kind: "creator"; first: FirstDraft }
  | { kind: "remove"; space: Space }
  | { kind: "analysis"; analysis: Analysis }
  | { kind: "ais" }
  | null;

const hrefOf = ({ kind, id }: Space) =>
  kind === "forum" ? forumHref(id) : kind === "room" ? roomHref(id) : undefined;

const startNote = ({ hosted, costs, allowance }: Account) =>
  hosted
    ? describeCost(costs.forum, allowance.left)
    : "예시 대본으로 진행돼요. 실제 분석이 아니에요.";

/** connect는 화면이 사는 동안 바뀌지 않는 함수여야 한다. */
export function LobbyApp({ connect = connectToLobby }: { connect?: () => LobbyConnection }) {
  const connection = useMemo(connect, [connect]);
  const lobby = useLobby(connection);
  const { home, billing } = lobby;
  const { account } = billing;
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  const spaces = home?.spaces ?? [];
  const pc = account?.pc;
  const guests = useGuests(account?.ais);
  const waiting = spaces.reduce((sum, { yours = 0 }) => sum + yours, 0);
  const now = useMemo(() => (home ? Date.now() : 0), [home]);
  useTitle("", waiting);
  const enter = (id: string | null) => {
    if (id) connection.go(forumHref(id));
    return id !== null;
  };
  /** 추천 주제를 고치지 않고 시작하면 그 주제에 맞춘 연사와 무대가 따라온다. */
  const draftOf = (topic: string): FirstDraft =>
    home?.starters.find((starter) => starter.topic === topic) ?? { topic };
  const start = async (topic: string) => {
    if (!account) return false;
    if (account.pc) {
      const to = calledIn(topic, guests.ais)?.id;
      const room = await lobby.begin(
        topic,
        [...new Set([...guests.picked, ...(to ? [to] : [])])],
        to,
      );
      if (room) connection.go(roomHref(room));
      return room !== null;
    }
    const { hosted, allowance, costs } = account;
    if (hosted && allowance.left < costs.forum) {
      billing.openPlans(true);
      return false;
    }
    return enter(await lobby.create(newForum(draftOf(topic), hosted)));
  };
  // 첫 화면을 그린 뒤 미리 받아, 누르면 창이 바로 열린다.
  useEffect(() => {
    if (home) SessionCreatorModal.preload();
  }, [home]);

  return (
    <div className="relative isolate min-h-dvh">
      <div className="ambient lobby-glow" />
      <AppBar
        width="max-w-6xl"
        actions={
          <>
            {account && !account.pc ? (
              <button
                type="button"
                onClick={() => billing.openPlans(false)}
                className="btn btn-plain tabular-nums"
              >
                {account.hosted ? `남은 이용량 ${account.allowance.left}` : "이용 방법"}
              </button>
            ) : null}
            {pc ? (
              <button type="button" onClick={() => setOpen({ kind: "ais" })} className="btn">
                내 AI
              </button>
            ) : null}
            <AccountLink account={account} />
          </>
        }
      />
      {lobby.notice ? <Notice message={lobby.notice} onClose={lobby.dismissNotice} /> : null}
      <main className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <AskHero
          words={pc ? PC_WORDS : FORUM_WORDS}
          starters={pc ? PC_STARTERS : (home?.starters ?? [])}
          autoFocus={window.location.hash === NEW}
          note={
            pc ? (
              <PcStatus
                pc={pc}
                covered={guests.picked.length > 0}
                busy={billing.working}
                onCheck={() => void lobby.checkPc()}
              />
            ) : account ? (
              <span className="tabular-nums">{startNote(account)}</span>
            ) : null
          }
          guests={pc ? <GuestPicker {...guests} now={now} /> : null}
          otherWay={
            pc ? "토론 무대로 보기" : account?.hosted ? "다른 방식으로 시작" : "무대와 연사 고르기"
          }
          busy={billing.working}
          onStart={start}
          onChoose={(topic) => setOpen({ kind: "creator", first: draftOf(topic) })}
        />
        {home ? (
          <SpaceList
            spaces={spaces}
            now={now}
            hrefOf={hrefOf}
            newRoomHref={
              pc
                ? undefined
                : spaces.some(({ kind }) => kind === "room")
                  ? `${roomHref()}${NEW}`
                  : roomHref()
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
            <h2 className="title">목록을 불러오지 못했어요</h2>
            <p className="text-sm text-muted">{lobby.failure}</p>
            <button type="button" onClick={() => void lobby.reload()} className="btn">
              다시 시도
            </button>
          </section>
        ) : null}
      </main>

      {open?.kind === "creator" && account ? (
        <SessionCreatorModal
          first={open.first}
          account={account}
          busy={billing.working}
          onClose={close}
          onCreate={async (input) => enter(await lobby.create(input))}
          onAnalyze={lobby.analyze}
          onOpenPlans={billing.openPlans}
        />
      ) : null}
      {open?.kind === "analysis" ? (
        <DecisionDialog decision={open.analysis.decision} onClose={close} />
      ) : null}
      {open?.kind === "ais" && account ? (
        <MyAisDialog
          ais={account.ais}
          busy={billing.working}
          now={now}
          door={findDoor(account)}
          onConnect={async (name, app) => {
            const made = await lobby.connectAi(name, app);
            if (made) guests.add(made.ai.id);
            return made;
          }}
          onRenew={lobby.renewAi}
          onDisconnect={lobby.disconnectAi}
          onRefresh={() => void lobby.refreshAis()}
          onClose={close}
        />
      ) : null}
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
