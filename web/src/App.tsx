import {
  type CSSProperties,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { connectToServer, type ForumConnection } from "./connection";
import { ForumTools } from "./ForumTools";
import { AccountLink } from "./hud/AccountLink";
import { Notice } from "./hud/Notice";
import { StageControls } from "./hud/StageControls";
import { StageHint } from "./hud/StageHint";
import { TimelineBar } from "./hud/TimelineBar";
import { TopBar } from "./hud/TopBar";
import { Plans } from "./Plans";
import {
  type StageCommand,
  type StageEvent,
  VENUE_CATALOG,
  type VenueTheme,
} from "./protocol/forum";
import { forumSpace } from "./protocol/home";
import { shortName } from "./protocol/labels";
import { LOBBY, NEW } from "./screens";
import { rebuttalOpponents } from "./snapshotViews";
import { readLocal, writeLocal } from "./storage";
import type { SyncConnectionState } from "./sync/liveSocket";
import { useForumSession } from "./useForumSession";
import { useStage } from "./useStage";
import { useTitle } from "./useTitle";

const loadPopover = () => import("./hud/CharacterPopover");
const CharacterPopover = lazy(() => loadPopover().then((m) => ({ default: m.CharacterPopover })));
const ProceedingsModal = lazy(() =>
  import("./hud/ProceedingsModal").then((m) => ({ default: m.ProceedingsModal })),
);

const SYNC_NOTICES: Partial<Record<SyncConnectionState, string>> = {
  reconnecting: "재연결 중",
  offline: "연결 끊김",
};
const HINT_KEY = "ai-forum:hint-seen";
const NO_EVENTS: readonly StageEvent[] = [];

/** connect는 앱이 사는 동안 바뀌지 않는 함수여야 한다. */
export function App({ connect = connectToServer }: { connect?: () => ForumConnection }) {
  const connection = useMemo(connect, [connect]);
  const forum = useForumSession(connection);
  const { mine } = forum;
  const billing = forum.account;
  const { snapshot } = forum;
  const session = snapshot?.session;
  const events = snapshot?.stage_events ?? NO_EVENTS;

  const [showsResult, setShowsResult] = useState(false);
  const [replayId, setReplayId] = useState<string | null>(null);
  const [venueChoice, setVenueChoice] = useState<{ sessionId: string; venue: VenueTheme }>();
  const [hintSeen, setHintSeen] = useState(() => readLocal(HINT_KEY) !== null);

  // 목록에 이미 장소가 있으므로 스냅샷을 기다리지 않고, 모를 때는 다른 장소를 잠깐 비추지 않는다.
  const active = session
    ? forumSpace(session)
    : forum.sessions.find((item) => item.id === forum.activeSessionId);
  const venue =
    venueChoice && venueChoice.sessionId === active?.id
      ? venueChoice.venue
      : (active?.venue ?? "hd2d_hall");
  const setVenue = (next: VenueTheme) =>
    active && setVenueChoice({ sessionId: active.id, venue: next });
  useTitle(active?.title);
  const replayEvent = events.find((event) => event.id === replayId) ?? null;
  const shownEvent = replayEvent ?? events.at(-1) ?? null;
  const proceedings = snapshot?.proceedings ?? session?.proceedings ?? null;
  const speakerName = useCallback(
    (id: string) => {
      if (id === "user") return "나";
      return shortName(session?.participants.find((p) => p.id === id)?.name ?? "연사");
    },
    [session?.participants],
  );

  const dismissHint = () => {
    writeLocal(HINT_KEY, 1);
    setHintSeen(true);
  };
  /** 무대에 지시하면 다시 보기를 끝내고 지금으로 돌아온다. */
  const direct = (command: StageCommand) => {
    setReplayId(null);
    void forum.direct(command);
  };
  // 첫 화면을 그린 뒤 미리 받아 두어, 연사를 누르면 바로 열린다.
  useEffect(() => void loadPopover(), []);
  const host = useRef<HTMLDivElement>(null);
  const stage = useStage(host, {
    snapshot,
    venue: forum.loading ? null : venue,
    replayEvent,
    onCommand: (command) => {
      if (!mine) return;
      dismissHint();
      direct(command);
    },
  });

  const glow = VENUE_CATALOG.find((item) => item.id === venue)?.accent;
  const empty = !forum.loading && !forum.activeSessionId;
  const ended = active?.status === "completed";
  const openResult = proceedings ? () => setShowsResult(true) : undefined;

  return (
    <div className="relative isolate min-h-dvh">
      <div className="ambient" style={{ "--glow": glow } as CSSProperties} />
      <TopBar
        sessions={mine || !active ? forum.sessions : [active, ...forum.sessions]}
        activeSessionId={forum.activeSessionId}
        syncNotice={session ? SYNC_NOTICES[forum.syncState] : undefined}
        creditsLeft={billing.account?.hosted ? billing.account.allowance.left : undefined}
        onOpenPlans={() => billing.openPlans(false)}
        onSelectSession={(id) => {
          setReplayId(null);
          forum.selectSession(id);
        }}
        newHref={`${LOBBY}${NEW}`}
        account={<AccountLink account={billing.account} />}
      />

      {forum.notice ? <Notice message={forum.notice} onClose={forum.dismissNotice} /> : null}

      <main className="mx-auto max-w-[1440px] px-4 pb-[var(--page-end)] sm:px-6">
        {active ? <h1 className="sr-only">{active.title}</h1> : null}
        {empty ? (
          <section className="flex flex-col items-center gap-4 py-10 text-center">
            <h1 className="text-2xl font-bold tracking-[-0.025em]">
              {forum.missing ? "포럼을 찾을 수 없어요" : "진행한 포럼이 없어요"}
            </h1>
            {forum.missing ? (
              <p className="text-muted">삭제되었거나 주소가 정확하지 않아요.</p>
            ) : null}
            <a href={LOBBY} className="btn btn-primary min-h-12 px-7 text-base">
              로비로 이동
            </a>
          </section>
        ) : null}

        {/* 무대는 한 번만 만들어 붙이므로, 보여 줄 포럼이 없을 때는 지우지 않고 가린다. */}
        <div hidden={empty} className="grid gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
          <div className="relative flex min-w-0 flex-col gap-4 lg:sticky lg:top-[var(--bar-height)] lg:col-span-7 lg:h-[var(--view-height)]">
            {forum.loading || active ? (
              <TimelineBar
                blueprint={session?.blueprint}
                currentPhaseIndex={
                  ended ? Number.MAX_SAFE_INTEGER : (session?.current_phase_index ?? 0)
                }
                events={events}
              />
            ) : null}
            {/* 낮은 창에서도 발언과 진행 독이 함께 보이도록 무대 너비를 높이에 맞춘다. */}
            <div className="relative mx-auto aspect-video w-full shrink-0 overflow-hidden rounded-3xl bg-raised shadow-2xl lg:max-w-[calc((100dvh-24rem)*16/9)]">
              <div ref={host} className="stage-host" />
              {stage.moved ? (
                <button
                  type="button"
                  onClick={stage.resetPlacement}
                  className="btn material animate-rise absolute top-3 left-3"
                >
                  자리 초기화
                </button>
              ) : null}
            </div>
            {stage.selection && session ? (
              <Suspense fallback={null}>
                <CharacterPopover
                  key={stage.selection.participant.id}
                  selection={stage.selection}
                  opponents={rebuttalOpponents(snapshot, stage.selection.participant.id)}
                  disabled={forum.busy || ended || !mine}
                  onCommand={direct}
                  onClose={stage.clearSelection}
                />
              </Suspense>
            ) : null}
            {session ? (
              <StageControls
                key={session.id}
                topic={session.topic}
                speakerCount={session.participants.length}
                onOpenResult={openResult}
                event={shownEvent}
                speakerName={speakerName(shownEvent?.speaker_id ?? "")}
                issue={snapshot.points?.find(({ id }) => id === shownEvent?.issue_id)?.title}
                replaying={replayEvent !== null}
                status={session.status}
                mode={session.control_mode}
                busy={forum.busy}
                speaking={forum.speaking}
                scripted={session.engine === "demo"}
                watching={!mine}
                onStart={forum.start}
                onNextTurn={forum.nextTurn}
                onPauseToggle={forum.togglePause}
                onModeChange={forum.setMode}
                onExitReplay={() => setReplayId(null)}
              />
            ) : null}
            {/* 끌 수 있는 때, 발언을 읽는 흐름을 막지 않는 자리에서만 알려 준다. */}
            {mine && !hintSeen && session?.status === "running" ? (
              <StageHint onClose={dismissHint} />
            ) : null}
          </div>

          <ForumTools
            forum={forum}
            venue={venue}
            onVenueChange={setVenue}
            replayId={replayId}
            onReplay={setReplayId}
            speakerName={speakerName}
            onCheer={stage.cheer}
          />
        </div>
      </main>

      <Suspense fallback={null}>
        {showsResult && proceedings ? (
          <ProceedingsModal
            proceedings={proceedings}
            onClose={() => setShowsResult(false)}
            onDownloadMarkdown={forum.downloadMarkdown}
            speakerName={speakerName}
            onFollowUp={
              mine
                ? (next) => {
                    setShowsResult(false);
                    void forum.followUp(next);
                  }
                : undefined
            }
          />
        ) : null}
      </Suspense>
      <Plans billing={billing} />
    </div>
  );
}
