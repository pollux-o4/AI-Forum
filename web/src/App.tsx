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
import { AppDialogs, loadCreator } from "./AppDialogs";
import { connectToServer, type ForumConnection } from "./connection";
import { Notice } from "./hud/Notice";
import { StageControls } from "./hud/StageControls";
import { Tabs } from "./hud/Tabs";
import { TimelineBar } from "./hud/TimelineBar";
import { TopBar } from "./hud/TopBar";
import { TranscriptList } from "./hud/TranscriptList";
import type { Guest } from "./protocol/account";
import {
  type StageCommand,
  type StageEvent,
  VENUE_CATALOG,
  type VenueTheme,
} from "./protocol/forum";
import { shortName } from "./protocol/labels";
import { QaBoard } from "./qa/QaBoard";
import { mcpAddress } from "./sessionUrl";
import { rebuttalOpponents } from "./snapshotViews";
import { readLocal, writeLocal } from "./storage";
import type { SyncConnectionState } from "./sync/liveSocket";
import { useForumSession } from "./useForumSession";
import { useStage } from "./useStage";

const loadPopover = () => import("./hud/CharacterPopover");
const CharacterPopover = lazy(() => loadPopover().then((m) => ({ default: m.CharacterPopover })));
const loadTools = () => import("./ToolsPanel");
const ToolsPanel = lazy(() => loadTools().then((m) => ({ default: m.ToolsPanel })));

const SYNC_NOTICES: Partial<Record<SyncConnectionState, string>> = {
  reconnecting: "다시 연결하는 중",
  offline: "연결 끊김",
};
const TABS = [
  { id: "qa", label: "질문" },
  { id: "transcript", label: "발언 기록" },
  { id: "tools", label: "진행 도구" },
] as const;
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

  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("qa");
  const [dialog, setDialog] = useState<"creator" | "proceedings" | null>(null);
  const [bookmarkedIds, setBookmarkedIds] = useState<ReadonlySet<string>>(new Set());
  const [replayId, setReplayId] = useState<string | null>(null);
  const [venueChoice, setVenueChoice] = useState<{ sessionId: string; venue: VenueTheme }>();
  const [hintSeen, setHintSeen] = useState(() => readLocal(HINT_KEY) !== null);

  // 목록에 이미 장소가 있으므로 스냅샷을 기다리지 않고, 모를 때는 다른 장소를 잠깐 비추지 않는다.
  const active = session ?? forum.sessions.find((item) => item.id === forum.activeSessionId);
  const venue =
    venueChoice && venueChoice.sessionId === active?.id
      ? venueChoice.venue
      : (active?.venue_theme ?? "hd2d_hall");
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

  // 첫 화면이 그려진 뒤 미리 받아, 도구 탭을 열 때 빈 칸이 보이지 않는다.
  useEffect(() => {
    if (session?.id) void loadTools();
  }, [session?.id]);

  // 손님은 도구를 열 때와 발언이 늘 때만 확인한다. 따로 되풀이해 묻지 않는다.
  const [guests, setGuests] = useState<{ room: string; list: readonly Guest[] } | null>(null);
  const { listGuests } = billing;
  // biome-ignore lint/correctness/useExhaustiveDependencies: 발언이 늘 때마다 다시 읽는다.
  useEffect(() => {
    if (tab !== "tools" || !session?.id || !mine) return;
    let stale = false;
    listGuests(session.id).then(
      (list) => !stale && setGuests({ room: session.id, list }),
      () => {},
    );
    return () => {
      stale = true;
    };
  }, [tab, session?.id, events.length, listGuests, mine]);

  const toggleBookmark = (id: string) => {
    const next = new Set(bookmarkedIds);
    if (!next.delete(id)) next.add(id);
    setBookmarkedIds(next);
  };
  const glow = VENUE_CATALOG.find((item) => item.id === venue)?.accent;
  const ended = active?.status === "completed";
  const openResult = proceedings ? () => setDialog("proceedings") : undefined;

  return (
    <div className="relative isolate min-h-dvh">
      <div className="ambient" style={{ "--glow": glow } as CSSProperties} />
      <TopBar
        sessions={mine || !session ? forum.sessions : [session, ...forum.sessions]}
        activeSessionId={forum.activeSessionId}
        syncNotice={session ? SYNC_NOTICES[forum.syncState] : undefined}
        creditsLeft={billing.account?.hosted ? billing.account.allowance.left : undefined}
        onOpenPlans={() => billing.openPlans(false)}
        onSelectSession={(id) => {
          setReplayId(null);
          forum.selectSession(id);
        }}
        onOpenCreator={() => setDialog("creator")}
        onApproachCreator={loadCreator}
      />

      {forum.notice ? <Notice message={forum.notice} onClose={forum.dismissNotice} /> : null}

      <main className="mx-auto max-w-[1440px] px-4 pb-[var(--page-end)] sm:px-6">
        {active ? <h1 className="sr-only">{active.topic}</h1> : null}
        {!forum.loading && !forum.activeSessionId ? (
          <section className="mb-6 flex flex-col items-center gap-3 py-10 text-center">
            <h1 className="text-3xl font-bold tracking-[-0.025em]">무엇을 결정하고 싶나요?</h1>
            <p className="text-base text-muted">
              서로 다른 관점의 AI가 얻는 것과 잃는 것을 비교해 추천안을 찾습니다.
            </p>
            <button
              type="button"
              onClick={() => setDialog("creator")}
              className="btn btn-primary mt-2 min-h-12 px-7 text-base"
            >
              시작하기
            </button>
          </section>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
          <div className="relative flex min-w-0 flex-col gap-4 lg:sticky lg:top-[var(--bar-height)] lg:col-span-7 lg:h-[var(--view-height)]">
            {forum.loading || active ? (
              <TimelineBar
                blueprint={active?.blueprint}
                currentPhaseIndex={
                  ended ? Number.MAX_SAFE_INTEGER : (active?.current_phase_index ?? 0)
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
                  자리 되돌리기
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
              <div className="animate-rise flex shrink-0 items-center justify-between gap-3 rounded-3xl bg-fill py-2 pr-2 pl-5 text-sm leading-relaxed text-muted">
                <span>
                  연사를 끌어 보세요. <b className="font-semibold text-label">발언대</b>에 놓으면
                  발언권을, <b className="font-semibold text-label">다른 연사</b>에게 놓으면 반론을
                  시킵니다.
                </span>
                <button type="button" onClick={dismissHint} className="btn">
                  알겠어요
                </button>
              </div>
            ) : null}
          </div>

          {session ? (
            <aside className="holds-scroll min-w-0 lg:col-span-5">
              <Tabs
                label="포럼 도구"
                tabs={mine ? TABS : TABS.filter(({ id }) => id !== "tools")}
                active={tab}
                onChange={setTab}
              >
                {tab === "qa" ? (
                  <QaBoard
                    items={snapshot.qa_items ?? []}
                    busy={forum.busy}
                    readOnly={!mine}
                    speakerName={speakerName}
                    onSubmitQuestion={forum.submitQuestion}
                    onAddContribution={forum.addContribution}
                    onUpvote={(id) => {
                      stage.cheer();
                      void forum.upvote(id);
                    }}
                    onMerge={forum.merge}
                    onDefer={forum.defer}
                    onRequestAnswer={forum.requestAnswer}
                  />
                ) : tab === "transcript" ? (
                  <TranscriptList
                    events={events}
                    speakerName={speakerName}
                    bookmarkedIds={bookmarkedIds}
                    replayEventId={replayId}
                    onSelectReplay={(id) => setReplayId(id === replayId ? null : id)}
                    onToggleBookmark={toggleBookmark}
                  />
                ) : (
                  <Suspense fallback={null}>
                    <ToolsPanel
                      key={session.id}
                      invite={{
                        disabled: billing.working || ended || !mine,
                        mcpUrl: mcpAddress(),
                        guests: guests?.room === session.id ? guests.list : [],
                        speakerName,
                        onInvite: () => billing.invite(session.id),
                      }}
                      intervene={{
                        venue,
                        toneLevel: forum.toneLevel,
                        disabled: forum.busy || ended || !mine,
                        onVenueChange: (next) =>
                          setVenueChoice({ sessionId: session.id, venue: next }),
                        onToneCommit: forum.setTone,
                        onIntervene: forum.intervene,
                        onInsertPhase: forum.insertPhase,
                      }}
                    />
                  </Suspense>
                )}
              </Tabs>
            </aside>
          ) : null}
        </div>
      </main>

      <AppDialogs
        forum={forum}
        open={dialog}
        proceedings={proceedings}
        onClose={() => setDialog(null)}
      />
    </div>
  );
}
