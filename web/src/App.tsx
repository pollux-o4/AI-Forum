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
import { InterventionBar } from "./hud/InterventionBar";
import { Notice } from "./hud/Notice";
import { StageControls } from "./hud/StageControls";
import { Tabs } from "./hud/Tabs";
import { TimelineBar } from "./hud/TimelineBar";
import { TopBar } from "./hud/TopBar";
import { TranscriptList } from "./hud/TranscriptList";
import {
  type StageCommand,
  type StageEvent,
  VENUE_CATALOG,
  type VenueTheme,
} from "./protocol/forum";
import { shortName } from "./protocol/labels";
import { QaBoard } from "./qa/QaBoard";
import { rebuttalOpponents, uniqueIssues } from "./snapshotViews";
import { readLocal, writeLocal } from "./storage";
import type { SyncConnectionState } from "./sync/wsClient";
import { useForumSession } from "./useForumSession";
import { useStage } from "./useStage";

const loadPopover = () => import("./hud/CharacterPopover");
const CharacterPopover = lazy(() => loadPopover().then((m) => ({ default: m.CharacterPopover })));
const loadCreator = () => import("./hud/SessionCreatorModal");
const SessionCreatorModal = lazy(() =>
  loadCreator().then((m) => ({ default: m.SessionCreatorModal })),
);
const ProceedingsModal = lazy(() =>
  import("./hud/ProceedingsModal").then((m) => ({ default: m.ProceedingsModal })),
);
const renderPreview = (venue: VenueTheme) =>
  import("./stage/preview").then((m) => m.renderVenuePreview(venue));

const SYNC_NOTICES: Partial<Record<SyncConnectionState, string>> = {
  reconnecting: "다시 연결하는 중",
  offline: "연결 끊김",
};
const TABS = [
  { id: "qa", label: "질문" },
  { id: "transcript", label: "발언 기록" },
  { id: "tools", label: "사회자 도구" },
] as const;
const HINT_KEY = "ai-forum:hint-seen";
const NO_EVENTS: readonly StageEvent[] = [];

export function App({ connect = connectToServer }: { connect?: () => ForumConnection }) {
  const forum = useForumSession(connect);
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
  const issues = useMemo(() => uniqueIssues(snapshot), [snapshot]);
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
      dismissHint();
      direct(command);
    },
  });

  const toggleBookmark = (id: string) => {
    const next = new Set(bookmarkedIds);
    if (!next.delete(id)) next.add(id);
    setBookmarkedIds(next);
  };
  const glow = VENUE_CATALOG.find((item) => item.id === venue)?.accent;
  const ended = active?.status === "completed";

  return (
    <div className="relative isolate min-h-dvh">
      <div className="ambient" style={{ "--glow": glow } as CSSProperties} />
      <TopBar
        sessions={forum.sessions}
        activeSessionId={forum.activeSessionId}
        syncNotice={session ? SYNC_NOTICES[forum.syncState] : undefined}
        onSelectSession={(id) => {
          setReplayId(null);
          forum.selectSession(id);
        }}
        onOpenProceedings={proceedings ? () => setDialog("proceedings") : undefined}
        onOpenCreator={() => setDialog("creator")}
        onApproachCreator={loadCreator}
      />

      {forum.notice ? <Notice message={forum.notice} onClose={forum.dismissNotice} /> : null}

      <main className="mx-auto max-w-[1440px] px-4 pb-[var(--page-end)] sm:px-6">
        {active ? <h1 className="sr-only">{active.topic}</h1> : null}
        {!forum.loading && !forum.activeSessionId ? (
          <section className="mb-6 flex flex-col items-center gap-3 py-10 text-center">
            <h1 className="text-3xl font-bold tracking-[-0.025em]">첫 포럼을 열어 보세요</h1>
            <p className="text-base text-muted">
              주제를 고르면 AI 연사들이 무대에서 토론을 시작합니다.
            </p>
            <button
              type="button"
              onClick={() => setDialog("creator")}
              className="btn btn-primary mt-2 min-h-12 px-7 text-base"
            >
              주제 고르기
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
                  disabled={forum.busy || ended}
                  onCommand={direct}
                  onClose={stage.clearSelection}
                />
              </Suspense>
            ) : null}
            {session && !hintSeen && !ended ? (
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
            {session ? (
              <StageControls
                key={session.id}
                event={shownEvent}
                speakerName={speakerName(shownEvent?.speaker_id ?? "")}
                replaying={replayEvent !== null}
                status={session.status}
                mode={session.control_mode}
                busy={forum.busy}
                speaking={forum.speaking}
                onStart={forum.start}
                onNextTurn={forum.nextTurn}
                onPauseToggle={forum.togglePause}
                onModeChange={forum.setMode}
                onExitReplay={() => setReplayId(null)}
              />
            ) : null}
          </div>

          {session ? (
            <aside className="holds-scroll min-w-0 lg:col-span-5">
              <Tabs label="포럼 도구" tabs={TABS} active={tab} onChange={setTab}>
                {tab === "qa" ? (
                  <QaBoard
                    items={snapshot.qa_items ?? []}
                    issues={issues}
                    busy={forum.busy}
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
                  <InterventionBar
                    venue={venue}
                    toneLevel={forum.toneLevel}
                    disabled={forum.busy || ended}
                    onVenueChange={(next) => setVenueChoice({ sessionId: session.id, venue: next })}
                    onToneCommit={forum.setTone}
                    onIntervene={forum.intervene}
                    onInsertPhase={forum.insertPhase}
                  />
                )}
              </Tabs>
            </aside>
          ) : null}
        </div>
      </main>

      <Suspense fallback={null}>
        {dialog === "creator" ? (
          <SessionCreatorModal
            presets={forum.presets}
            busy={forum.busy}
            renderPreview={renderPreview}
            onClose={() => setDialog(null)}
            onCreate={forum.createSession}
          />
        ) : null}
        {dialog === "proceedings" && proceedings ? (
          <ProceedingsModal
            proceedings={proceedings}
            onClose={() => setDialog(null)}
            onDownloadMarkdown={forum.downloadMarkdown}
            onStartSpinOff={(topic) => {
              setDialog(null);
              void forum.spinOff(topic);
            }}
          />
        ) : null}
      </Suspense>
    </div>
  );
}
