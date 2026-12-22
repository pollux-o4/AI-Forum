import { lazy, Suspense, useCallback, useMemo, useRef, useState } from "react";
import { CharacterPopover } from "./hud/CharacterPopover";
import { InterventionBar } from "./hud/InterventionBar";
import { StageControls } from "./hud/StageControls";
import { Tabs } from "./hud/Tabs";
import { TimelineBar } from "./hud/TimelineBar";
import { TranscriptList } from "./hud/TranscriptList";
import type { Issue, SessionSnapshot, StageEvent, VenueTheme } from "./protocol/forum";
import { shortName } from "./protocol/labels";
import { QaBoard } from "./qa/QaBoard";
import { readLocal, writeLocal } from "./storage";
import type { SyncConnectionState } from "./sync/wsClient";
import { useForumSession } from "./useForumSession";
import { useStage } from "./useStage";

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

function uniqueIssues(snapshot: SessionSnapshot | null): Issue[] {
  const byTitle = new Map<string, Issue>();
  for (const issue of snapshot?.issue_summaries?.flatMap((summary) => summary.issues ?? []) ?? []) {
    const key = issue.title.trim().toLowerCase();
    if (key && !byTitle.has(key)) byTitle.set(key, issue);
  }
  return [...byTitle.values()];
}

/** 화면에 보이는 발언자와 겹치지 않게, 가장 최근에 말한 사람을 반론 상대 맨 앞에 둔다. */
function rebuttalOpponents(snapshot: SessionSnapshot | null, actorId: string) {
  const speakers = snapshot?.session.participants.filter(
    (p) => p.role !== "audience" && p.id !== actorId,
  );
  const recent = snapshot?.stage_events?.findLast((e) => e.speaker_id !== actorId)?.speaker_id;
  return (speakers ?? []).sort((a, b) => Number(b.id === recent) - Number(a.id === recent));
}

export function App() {
  const forum = useForumSession();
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
  const host = useRef<HTMLDivElement>(null);
  const stage = useStage(host, {
    snapshot,
    venue: forum.loading ? null : venue,
    replayEvent,
    onCommand: (command) => {
      dismissHint();
      setReplayId(null);
      void forum.direct(command);
    },
  });

  const toggleBookmark = (id: string) => {
    const next = new Set(bookmarkedIds);
    if (!next.delete(id)) next.add(id);
    setBookmarkedIds(next);
  };
  const ended = session?.status === "completed";
  const syncNotice = session ? SYNC_NOTICES[forum.syncState] : undefined;

  return (
    <div className="min-h-dvh text-slate-100">
      <header className="mx-auto flex max-w-[1440px] items-center gap-2 px-3 pt-3 sm:px-4">
        <img src="/icon.svg" alt="AI-Forum" className="h-9 w-9 shrink-0 rounded-lg" />
        {forum.sessions.length > 0 ? (
          <select
            aria-label="포럼 고르기"
            value={forum.activeSessionId ?? ""}
            onChange={(event) => {
              setReplayId(null);
              forum.selectSession(event.target.value);
            }}
            className="field flex-1 truncate font-semibold lg:max-w-xl"
          >
            {forum.sessions.map((item) => (
              <option key={item.id} value={item.id}>
                {item.topic}
              </option>
            ))}
          </select>
        ) : null}
        <span className="flex-1 max-lg:hidden" />
        {syncNotice ? (
          <span role="status" className="chip border-amber-500/50 text-amber-300">
            {syncNotice}
          </span>
        ) : null}
        {proceedings ? (
          <button type="button" onClick={() => setDialog("proceedings")} className="btn">
            회의록
          </button>
        ) : null}
        <button
          type="button"
          onPointerEnter={loadCreator}
          onFocus={loadCreator}
          onClick={() => setDialog("creator")}
          className="btn"
        >
          새 포럼
        </button>
      </header>

      {forum.notice ? (
        <div
          role="alert"
          className="animate-rise fixed inset-x-3 top-3 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-amber-400/60 bg-slate-950 py-2 pr-2 pl-4 text-sm shadow-2xl"
        >
          {forum.notice}
          <button
            type="button"
            onClick={forum.dismissNotice}
            aria-label="알림 닫기"
            className="btn btn-icon"
          >
            ✕
          </button>
        </div>
      ) : null}

      <main className="mx-auto max-w-[1440px] p-3 sm:p-4">
        {active ? <h1 className="sr-only">{active.topic}</h1> : null}
        {!forum.loading && !forum.activeSessionId ? (
          <section className="panel mb-3 flex flex-col items-center gap-3 py-8 text-center">
            <h1 className="text-lg font-semibold text-white">첫 포럼을 열어 보세요</h1>
            <p className="text-sm text-slate-300">
              주제를 고르면 AI 연사들이 무대에서 토론을 시작합니다.
            </p>
            <button
              type="button"
              onClick={() => setDialog("creator")}
              className="btn btn-primary px-6"
            >
              주제 고르기
            </button>
          </section>
        ) : null}

        <div className="grid gap-3 lg:grid-cols-12 lg:items-start">
          <div className="relative flex min-w-0 flex-col gap-3 lg:col-span-7">
            <div className="relative aspect-video overflow-hidden rounded-2xl border border-slate-800 bg-[#0a0f1e]">
              <div ref={host} className="stage-host" />
              {stage.moved ? (
                <button
                  type="button"
                  onClick={stage.resetPlacement}
                  className="btn absolute top-2 left-2"
                >
                  자리 되돌리기
                </button>
              ) : null}
            </div>
            {stage.selection && session ? (
              <CharacterPopover
                key={stage.selection.participant.id}
                selection={stage.selection}
                opponents={rebuttalOpponents(snapshot, stage.selection.participant.id)}
                disabled={forum.busy || ended}
                onCommand={(command) => {
                  setReplayId(null);
                  void forum.direct(command);
                }}
                onClose={stage.clearSelection}
              />
            ) : null}
            {session && !hintSeen && !ended ? (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-400/40 bg-amber-400/10 py-2 pr-2 pl-4 text-sm text-amber-100">
                <span>
                  연사를 끌어 보세요. <b>발언대</b>에 놓으면 발언권을, <b>다른 연사</b>에게 놓으면
                  반론을 시킵니다.
                </span>
                <button type="button" onClick={dismissHint} className="btn">
                  알겠어요
                </button>
              </div>
            ) : null}
            {session ? (
              <>
                <StageControls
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
                <TimelineBar
                  blueprint={session.blueprint}
                  currentPhaseIndex={ended ? Number.MAX_SAFE_INTEGER : session.current_phase_index}
                  events={events}
                />
              </>
            ) : null}
          </div>

          {session ? (
            <aside className="min-w-0 lg:col-span-5">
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
                    disabled={forum.busy || Boolean(ended)}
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
