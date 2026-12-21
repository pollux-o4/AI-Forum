import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CharacterPopover } from "./hud/CharacterPopover";
import { InterventionBar } from "./hud/InterventionBar";
import { MobileDrawer } from "./hud/MobileDrawer";
import { ProceedingsModal } from "./hud/ProceedingsModal";
import { SessionCreatorModal } from "./hud/SessionCreatorModal";
import { formatSyncStatus, TimelineBar } from "./hud/TimelineBar";
import {
  type ContributionKind,
  type ControlMode,
  DEFAULT_BLUEPRINT,
  type ForumBlueprint,
  type ForumPreset,
  type ForumSession,
  type ForumStage,
  type InterventionKind,
  type Participant,
  type PerfTelemetry,
  type QuestionKind,
  type SessionSnapshot,
  type SpeechAct,
  type StageCharacterSelection,
  type StageEvent,
  VENUE_CATALOG,
  type VenueTheme,
} from "./protocol/forum";
import { QaBoard } from "./qa/QaBoard";
import { mountPixelStage, renderVenuePreviewDataUrl, type StageHandle } from "./stage/pixelStage";
import { createForumClient } from "./sync/forumClient";
import { SessionSyncClient, type SyncConnectionState } from "./sync/wsClient";

const INITIAL_TELEMETRY: PerfTelemetry = {
  fps: 60,
  p50Ms: 16.6,
  p95Ms: 16.6,
  droppedFrames: 0,
  qualityTier: "full",
};

const FALLBACK_BLUEPRINT: ForumBlueprint = {
  id: "default-blueprint",
  name: "기본 4단계 포럼",
  phases: DEFAULT_BLUEPRINT.map((item, index) => ({
    id: `phase-${index}-${item.stage}`,
    stage: item.stage,
    title: item.label,
    purpose: item.purpose,
    execution_mode: item.stage === "qa" ? "board_prioritized" : "sequential",
    required_artifact:
      item.stage === "keynote"
        ? "discussion_frame"
        : item.stage === "presentation"
          ? "presentation_evidence"
          : item.stage === "panel"
            ? "debate_positions"
            : "qa_answers",
    allow_dynamic_next: true,
  })),
};

const SPEECH_ACT_LABELS: Record<SpeechAct, string> = {
  frame: "틀 설정",
  present: "발표",
  claim: "주장",
  rebuttal: "반론",
  evidence: "근거",
  question: "질문",
  synthesis: "종합",
  concession: "부분 수용",
  answer: "답변",
};

const ROLE_LABELS: Record<string, string> = {
  keynote_speaker: "기조연설자",
  presenter: "발표자",
  guest_panelist: "초청 패널",
  moderator: "사회자",
  audience: "청중",
};

function parseSessionIdFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/session\/([^/]+)\/?$/);
  if (!match) {
    return null;
  }
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

function updateUrlSession(sessionId: string | null, mode: "replace" | "push" = "replace") {
  if (typeof window === "undefined") {
    return;
  }
  const targetPath = sessionId ? `/session/${encodeURIComponent(sessionId)}` : "/";
  if (window.location.pathname === targetPath) {
    return;
  }
  if (mode === "push") {
    window.history.pushState(null, "", targetPath);
  } else {
    window.history.replaceState(null, "", targetPath);
  }
}

export function App() {
  const client = useMemo(() => createForumClient(), []);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const stageHandleRef = useRef<StageHandle | null>(null);
  const lastAppliedEventIdRef = useRef<string | null>(null);

  const [presets, setPresets] = useState<ForumPreset[]>([]);
  const [sessions, setSessions] = useState<ForumSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<SessionSnapshot | null>(null);
  const [syncState, setSyncState] = useState<SyncConnectionState>("offline");
  const [telemetry, setTelemetry] = useState<PerfTelemetry>(INITIAL_TELEMETRY);
  const [selectedCharacter, setSelectedCharacter] = useState<StageCharacterSelection | null>(null);
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(() => new Set());
  const [replayEventId, setReplayEventId] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<"qa" | "transcript">("qa");
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [creatorInitialTopic, setCreatorInitialTopic] = useState("");
  const [proceedingsOpen, setProceedingsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toneOffset, setToneOffset] = useState(0);
  const [activeVenue, setActiveVenue] = useState<VenueTheme>("hd2d_hall");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(true);

  const venuePreviews = useMemo<Record<VenueTheme, string>>(() => {
    if (!creatorOpen) {
      return {
        hd2d_hall: "",
        twilight_studio: "",
        cyber_neon: "",
      };
    }
    return {
      hd2d_hall: renderVenuePreviewDataUrl("hd2d_hall"),
      twilight_studio: renderVenuePreviewDataUrl("twilight_studio"),
      cyber_neon: renderVenuePreviewDataUrl("cyber_neon"),
    };
  }, [creatorOpen]);

  const showError = useCallback((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    setErrorMessage(message);
  }, []);

  useEffect(() => {
    if (!errorMessage) {
      return;
    }
    const timer = window.setTimeout(() => setErrorMessage(null), 6000);
    return () => window.clearTimeout(timer);
  }, [errorMessage]);

  const applySnapshot = useCallback((next: SessionSnapshot) => {
    setSnapshot(next);
    setSessions((prev) => {
      const idx = prev.findIndex((item) => item.id === next.session.id);
      if (idx === -1) {
        return [next.session, ...prev];
      }
      const updated = [...prev];
      updated[idx] = next.session;
      return updated;
    });
  }, []);

  // Mount PixiJS 2D stage once
  useEffect(() => {
    const container = stageContainerRef.current;
    if (!container) {
      return;
    }
    const handle = mountPixelStage(container, {
      onCharacterSelect: (selection) => setSelectedCharacter(selection),
    });
    stageHandleRef.current = handle;

    const telemetryTimer = window.setInterval(() => {
      setTelemetry(handle.getPerfTelemetry());
    }, 1000);

    return () => {
      window.clearInterval(telemetryTimer);
      handle.destroy();
      stageHandleRef.current = null;
    };
  }, []);

  // Sync snapshot & latest stage event into Pixi stage
  useEffect(() => {
    const handle = stageHandleRef.current;
    if (!handle || !snapshot) {
      return;
    }
    if (snapshot.session.venue_theme) {
      setActiveVenue(snapshot.session.venue_theme);
    }
    handle.syncSnapshot(snapshot);
    const events = snapshot.stage_events ?? [];
    const latest = events[events.length - 1];
    if (latest && latest.id !== lastAppliedEventIdRef.current) {
      lastAppliedEventIdRef.current = latest.id;
      handle.applyEvent(latest);
    }
  }, [snapshot]);

  const handleQuickSwitchVenue = (venue: VenueTheme) => {
    setActiveVenue(venue);
    stageHandleRef.current?.setVenue(venue);
  };

  // Highlight bookmarked/replayed event on stage
  useEffect(() => {
    const handle = stageHandleRef.current;
    if (!handle) {
      return;
    }
    if (!replayEventId || !snapshot) {
      handle.highlightBookmark(null);
      return;
    }
    const target =
      (snapshot.stage_events ?? []).find((event) => event.id === replayEventId) ?? null;
    handle.highlightBookmark(target);
  }, [replayEventId, snapshot]);

  // Load presets and sessions on mount
  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        const [loadedPresets, loadedSessions] = await Promise.all([
          client.listPresets(),
          client.listSessions(),
        ]);
        if (cancelled) {
          return;
        }
        setPresets(loadedPresets);
        setSessions(loadedSessions);

        const urlSessionId = parseSessionIdFromPath(window.location.pathname);
        if (urlSessionId && loadedSessions.some((item) => item.id === urlSessionId)) {
          setActiveSessionId(urlSessionId);
          updateUrlSession(urlSessionId, "replace");
        } else if (loadedSessions.length > 0) {
          const latestId = loadedSessions[0].id;
          setActiveSessionId(latestId);
          updateUrlSession(latestId, "replace");
        }
      } catch (err) {
        if (!cancelled) {
          showError(err);
        }
      } finally {
        if (!cancelled) {
          setLoadingInitial(false);
        }
      }
    }
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [client, showError]);

  // Connect live WebSocket sync for active session (zero polling)
  useEffect(() => {
    if (!activeSessionId) {
      setSyncState("offline");
      setSnapshot(null);
      return;
    }

    lastAppliedEventIdRef.current = null;
    setSelectedCharacter(null);
    setReplayEventId(null);

    const syncClient = new SessionSyncClient({
      sessionId: activeSessionId,
      onSnapshot: (next) => applySnapshot(next),
      onStateChange: (state) => setSyncState(state),
      onError: (msg) => setErrorMessage(msg),
    });

    syncClient.connect();

    // Fetch initial snapshot immediately so UI renders without waiting for first WS push
    client
      .getSnapshot(activeSessionId)
      .then((initial) => applySnapshot(initial))
      .catch((err) => showError(err));

    return () => {
      syncClient.dispose();
    };
  }, [activeSessionId, applySnapshot, client, showError]);

  const handleSelectSession = (sessionId: string) => {
    setActiveSessionId(sessionId);
    updateUrlSession(sessionId, "push");
  };

  const handleOpenCreator = (initialTopic = "") => {
    setCreatorInitialTopic(initialTopic);
    setCreatorOpen(true);
  };

  const handleCreateSession = async (input: {
    topic: string;
    presetId?: string;
    venueTheme: VenueTheme;
    participants: Participant[];
  }) => {
    setBusy(true);
    try {
      const created = await client.createSession({
        preset_id: input.presetId,
        topic: input.topic,
        venue_theme: input.venueTheme,
        participants: input.participants,
      });
      applySnapshot(created);
      setActiveVenue(created.session.venue_theme ?? input.venueTheme);
      stageHandleRef.current?.setVenue(created.session.venue_theme ?? input.venueTheme);
      setActiveSessionId(created.session.id);
      updateUrlSession(created.session.id, "push");
      setCreatorOpen(false);
      setCreatorInitialTopic("");
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleStart = async () => {
    if (!activeSessionId) return;
    setBusy(true);
    try {
      applySnapshot(await client.startSession(activeSessionId));
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleNextTurn = async () => {
    if (!activeSessionId) return;
    setBusy(true);
    try {
      applySnapshot(await client.stepSession(activeSessionId));
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleModeChange = async (mode: ControlMode) => {
    if (!activeSessionId) return;
    setBusy(true);
    try {
      applySnapshot(await client.setControlMode(activeSessionId, mode));
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handlePauseToggle = async () => {
    if (!activeSessionId || !snapshot) return;
    setBusy(true);
    try {
      const kind: InterventionKind = snapshot.session.status === "paused" ? "resume" : "pause";
      applySnapshot(await client.sendIntervention(activeSessionId, { kind }));
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleToneChange = async (offset: number) => {
    setToneOffset(offset);
    if (!activeSessionId) return;
    try {
      applySnapshot(
        await client.sendIntervention(activeSessionId, {
          kind: "adjust_tone",
          tone_offset: offset,
        }),
      );
    } catch (err) {
      showError(err);
    }
  };

  const handleIntervene = async (
    kind: InterventionKind,
    payload?: { content?: string; target_id?: string },
  ) => {
    if (!activeSessionId) return;
    setBusy(true);
    try {
      applySnapshot(
        await client.sendIntervention(activeSessionId, {
          kind,
          content: payload?.content,
          target_id: payload?.target_id,
        }),
      );
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleInsertPhase = async (stage: ForumStage, title: string) => {
    if (!activeSessionId) return;
    setBusy(true);
    try {
      applySnapshot(
        await client.sendIntervention(activeSessionId, {
          kind: "insert_phase",
          content: title,
          payload: {
            stage,
            title,
            purpose: "사회자 동적 삽입 단계",
            execution_mode: "interactive_debate",
            required_artifact: "debate_positions",
            allow_dynamic_next: true,
          },
        }),
      );
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBookmark = (eventId: string) => {
    setBookmarkedIds((prev) => {
      const next = new Set(prev);
      if (next.has(eventId)) {
        next.delete(eventId);
      } else {
        next.add(eventId);
      }
      return next;
    });
  };

  const refreshSnapshot = async () => {
    if (!activeSessionId) return;
    try {
      applySnapshot(await client.getSnapshot(activeSessionId));
    } catch (err) {
      showError(err);
    }
  };

  const handleSubmitQuestion = async (input: {
    kind: QuestionKind;
    prompt: string;
    issueId?: string;
  }) => {
    if (!activeSessionId) return;
    setBusy(true);
    try {
      await client.submitQaItem(activeSessionId, {
        kind: input.kind,
        prompt: input.prompt,
        issue_id: input.issueId,
      });
      await refreshSnapshot();
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleAddContribution = async (
    itemId: string,
    input: { kind: ContributionKind; body: string },
  ) => {
    if (!activeSessionId) return;
    setBusy(true);
    try {
      await client.addQaContribution(activeSessionId, itemId, {
        kind: input.kind,
        body: input.body,
      });
      await refreshSnapshot();
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleUpvoteQa = async (itemId: string) => {
    if (!activeSessionId) return;
    stageHandleRef.current?.triggerUpvoteFx();
    try {
      await client.upvoteQaItem(activeSessionId, itemId, { delta: 1 });
      await refreshSnapshot();
    } catch (err) {
      showError(err);
    }
  };

  const handleMergeQa = async (targetId: string, sourceId: string) => {
    if (!activeSessionId) return;
    setBusy(true);
    try {
      await client.mergeQaItems(activeSessionId, targetId, sourceId);
      await refreshSnapshot();
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleDeferQa = async (itemId: string) => {
    if (!activeSessionId) return;
    setBusy(true);
    try {
      await client.deferQaItem(activeSessionId, itemId);
      await refreshSnapshot();
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleRequestAnswerQa = async (itemId: string) => {
    if (!activeSessionId) return;
    setBusy(true);
    try {
      await client.answerQaItem(activeSessionId, itemId);
      await refreshSnapshot();
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadMarkdown = async () => {
    if (!activeSessionId) return;
    try {
      const markdown = await client.getProceedingsMarkdown(activeSessionId);
      const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `ai-forum-${activeSessionId}.md`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      showError(err);
    }
  };

  const handleStartSpinOff = async (seedTopic: string) => {
    if (!activeSessionId) return;
    setProceedingsOpen(false);
    setBusy(true);
    try {
      const spun = await client.createSpinOff(activeSessionId, seedTopic);
      applySnapshot(spun);
      setActiveSessionId(spun.session.id);
      updateUrlSession(spun.session.id, "push");
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const events: StageEvent[] = snapshot?.stage_events ?? [];
  const participants = snapshot?.session.participants ?? [];
  const participantMap = useMemo(() => {
    const map = new Map<string, Participant>();
    for (const p of participants) {
      map.set(p.id, p);
    }
    return map;
  }, [participants]);

  const activeEvent = useMemo(() => {
    if (replayEventId) {
      return events.find((item) => item.id === replayEventId) ?? events[events.length - 1] ?? null;
    }
    return events[events.length - 1] ?? null;
  }, [events, replayEventId]);

  const syncLabel = formatSyncStatus(syncState);
  const syncPillClass =
    syncLabel === "실시간"
      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
      : syncLabel === "재동기화"
        ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
        : "border-rose-500/40 bg-rose-500/10 text-rose-300";

  const proceedings = snapshot?.proceedings ?? snapshot?.session.proceedings ?? null;
  const blueprint = snapshot?.session.blueprint ?? FALLBACK_BLUEPRINT;
  const issues = useMemo(() => {
    const seen = new Set<string>();
    const unique: { id: string; title: string; description?: string; raised_by: string }[] = [];
    for (const summary of snapshot?.issue_summaries ?? []) {
      for (const issue of summary.issues ?? []) {
        const key = issue.title.trim().toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        unique.push(issue);
      }
    }
    return unique;
  }, [snapshot?.issue_summaries]);

  const qaPane = (
    <QaBoard
      items={snapshot?.qa_items ?? []}
      issues={issues}
      busy={busy}
      onSubmitQuestion={handleSubmitQuestion}
      onAddContribution={handleAddContribution}
      onUpvote={handleUpvoteQa}
      onMerge={handleMergeQa}
      onDefer={handleDeferQa}
      onRequestAnswer={handleRequestAnswerQa}
    />
  );

  const timelinePane = (
    <div className="flex flex-col gap-3">
      <TimelineBar
        blueprint={blueprint}
        currentPhaseIndex={snapshot?.session.current_phase_index ?? 0}
        events={events}
        bookmarkedIds={bookmarkedIds}
        replayEventId={replayEventId}
        syncStatus={syncState}
        telemetry={telemetry}
        onInsertPhase={handleInsertPhase}
        onSelectReplay={(id) => setReplayEventId(id)}
        onExitReplay={() => setReplayEventId(null)}
        onToggleBookmark={handleToggleBookmark}
      />
      <TranscriptList
        events={events}
        participantMap={participantMap}
        bookmarkedIds={bookmarkedIds}
        replayEventId={replayEventId}
        onSelectReplay={(id) => setReplayEventId(id)}
        onToggleBookmark={handleToggleBookmark}
      />
    </div>
  );

  const interventionPane = (
    <InterventionBar
      mode={snapshot?.session.control_mode ?? "auto_mode"}
      status={snapshot?.session.status ?? "draft"}
      toneOffset={toneOffset}
      disabled={!activeSessionId || busy}
      onModeChange={handleModeChange}
      onStart={handleStart}
      onPauseToggle={handlePauseToggle}
      onNextTurn={handleNextTurn}
      onToneChange={handleToneChange}
      onIntervene={handleIntervene}
    />
  );

  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-slate-950 text-slate-100">
      {/* Sticky compact top header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src="/icon.svg"
              alt="AI-Forum"
              className="h-7 w-7 shrink-0 rounded-lg border border-slate-700"
            />
            <span className="text-sm font-bold tracking-tight text-white">AI-Forum</span>

            {sessions.length > 0 ? (
              <select
                aria-label="세션 전환"
                value={activeSessionId ?? ""}
                onChange={(e) => handleSelectSession(e.target.value)}
                className="max-w-[170px] truncate rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 outline-none focus:border-amber-400 sm:max-w-[260px]"
              >
                {sessions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.topic}
                  </option>
                ))}
              </select>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => handleOpenCreator("")}
              className="cursor-pointer rounded-lg bg-amber-400 px-2.5 py-1 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-300"
            >
              + 새 포럼
            </button>
            <button
              type="button"
              disabled={!proceedings}
              onClick={() => setProceedingsOpen(true)}
              className="relative cursor-pointer rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-45"
            >
              회의록
              {proceedings ? (
                <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-emerald-400 align-middle" />
              ) : null}
            </button>
            <span
              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${syncPillClass}`}
            >
              {syncLabel}
            </span>
          </div>
        </div>
      </header>

      {/* Optimistic dismissible error banner */}
      {errorMessage ? (
        <div className="mx-auto mt-2 max-w-[1440px] px-3 sm:px-4">
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
          >
            <span className="min-w-0 truncate">{errorMessage}</span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="cursor-pointer shrink-0 rounded px-1.5 py-0.5 text-[11px] text-rose-300 hover:bg-rose-500/20"
            >
              닫기
            </button>
          </div>
        </div>
      ) : null}

      <main className="mx-auto flex max-w-[1440px] flex-col gap-3 p-3 sm:p-4">
        {!loadingInitial && !activeSessionId ? (
          <section className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-700 bg-slate-900/40 px-6 py-10 text-center">
            <h1 className="text-base font-semibold text-white">진행 중인 포럼이 없습니다</h1>
            <p className="max-w-md text-xs text-slate-400">
              새 포럼을 생성하면 2D 픽셀 디지털 트윈 강당에서 기조연설, 발표, 패널 토의, 청중 Q&A가
              실시간으로 펼쳐집니다.
            </p>
            <button
              type="button"
              onClick={() => handleOpenCreator("")}
              className="cursor-pointer rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-300"
            >
              첫 포럼 시작하기
            </button>
          </section>
        ) : null}

        <div className="flex flex-col gap-3 lg:grid lg:grid-cols-12 lg:items-start">
          {/* Left 7 columns: Stage + Live Subtitle + Timeline + Intervention */}
          <div className="flex min-w-0 flex-col gap-3 lg:col-span-7">
            <div className="sticky top-[49px] z-20 flex flex-col gap-2 bg-slate-950/95 pb-1 lg:static lg:bg-transparent lg:pb-0">
              {/* Compact Live Venue Quick-Switch Bar */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-slate-800/80 bg-slate-900/70 px-2.5 py-1.5">
                <span className="text-[11px] font-medium text-slate-400">무대 장소</span>
                <div className="flex flex-wrap items-center gap-1">
                  {VENUE_CATALOG.map((venue) => {
                    const selected = activeVenue === venue.id;
                    return (
                      <button
                        key={venue.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => handleQuickSwitchVenue(venue.id)}
                        className={`flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                          selected
                            ? "border-amber-400/80 bg-amber-400/15 text-amber-200"
                            : "border-slate-700 bg-slate-950/60 text-slate-300 hover:border-slate-500 hover:text-white"
                        }`}
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: venue.accent }}
                        />
                        <span>{venue.name.replace(/^(HD-2D |2\.5D |시네마틱 )/, "")}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 16:9 HD-2D / Hi-Bit Pixel Digital Twin Stage */}
              <div className="relative aspect-video w-full max-h-[430px] overflow-hidden rounded-2xl border border-slate-800 bg-[#0a0f1e]">
                <div ref={stageContainerRef} className="h-full w-full" />
                <CharacterPopover
                  selection={selectedCharacter}
                  onSelectSpeaker={(participantId) => {
                    void handleIntervene("select_speaker", { target_id: participantId });
                    setSelectedCharacter(null);
                  }}
                  onDirectRebuttal={(participantId) => {
                    void handleIntervene("direct_rebuttal", { target_id: participantId });
                    setSelectedCharacter(null);
                  }}
                  onClose={() => setSelectedCharacter(null)}
                />
              </div>

              {/* Live Subtitle Banner */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2 text-xs shadow-sm">
                {replayEventId ? (
                  <div className="mb-1.5 flex items-center justify-between gap-2 rounded-lg border border-amber-400/40 bg-amber-400/10 px-2 py-1 text-[11px] text-amber-200">
                    <span>북마크/리플레이 구간을 검토 중입니다.</span>
                    <button
                      type="button"
                      onClick={() => setReplayEventId(null)}
                      className="cursor-pointer rounded bg-amber-400/20 px-1.5 py-0.5 font-medium text-amber-100 hover:bg-amber-400/30"
                    >
                      실시간으로 복귀
                    </button>
                  </div>
                ) : null}

                {activeEvent ? (
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-white">
                        {participantMap.get(activeEvent.speaker_id)?.name ?? activeEvent.speaker_id}
                      </span>
                      <span className="rounded-full border border-sky-400/40 bg-sky-400/10 px-2 py-0.5 text-[10px] font-medium text-sky-300">
                        {SPEECH_ACT_LABELS[activeEvent.speech_act] ?? activeEvent.speech_act}
                      </span>
                      <span className="ml-auto text-[10px] text-slate-500">#{activeEvent.seq}</span>
                    </div>
                    <p className="leading-relaxed text-slate-200">{activeEvent.body}</p>
                  </div>
                ) : (
                  <p className="text-slate-400">
                    {activeSessionId
                      ? "발언 대기 중입니다. 사회자 컨트롤에서 포럼을 시작하거나 다음 턴을 진행하세요."
                      : "세션을 선택하거나 새 포럼을 만들어 시작하세요."}
                  </p>
                )}
              </div>
            </div>

            {/* Desktop Timeline + Intervention */}
            <div className="hidden flex-col gap-3 lg:flex">
              <TimelineBar
                blueprint={blueprint}
                currentPhaseIndex={snapshot?.session.current_phase_index ?? 0}
                events={events}
                bookmarkedIds={bookmarkedIds}
                replayEventId={replayEventId}
                syncStatus={syncState}
                telemetry={telemetry}
                onInsertPhase={handleInsertPhase}
                onSelectReplay={(id) => setReplayEventId(id)}
                onExitReplay={() => setReplayEventId(null)}
                onToggleBookmark={handleToggleBookmark}
              />
              {interventionPane}
            </div>

            {/* Mobile Drawer (< lg) */}
            <MobileDrawer
              qaPane={qaPane}
              timelinePane={timelinePane}
              interventionPane={interventionPane}
            />
          </div>

          {/* Right 5 columns: Desktop Tabbed Q&A Board / Transcript */}
          <aside className="hidden min-w-0 flex-col gap-2 lg:col-span-5 lg:flex">
            <div
              role="tablist"
              aria-label="우측 포럼 패널"
              className="grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-slate-950/90 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === "qa"}
                onClick={() => setRightTab("qa")}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  rightTab === "qa"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
                }`}
              >
                청중 Q&A 보드
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === "transcript"}
                onClick={() => setRightTab("transcript")}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  rightTab === "transcript"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
                }`}
              >
                발언 기록 ({events.length})
              </button>
            </div>

            {rightTab === "qa" ? (
              qaPane
            ) : (
              <TranscriptList
                events={events}
                participantMap={participantMap}
                bookmarkedIds={bookmarkedIds}
                replayEventId={replayEventId}
                onSelectReplay={(id) => setReplayEventId(id)}
                onToggleBookmark={handleToggleBookmark}
              />
            )}
          </aside>
        </div>
      </main>

      <SessionCreatorModal
        open={creatorOpen}
        presets={presets}
        venuePreviews={venuePreviews}
        initialTopic={creatorInitialTopic}
        onClose={() => setCreatorOpen(false)}
        onCreate={(input) => {
          void handleCreateSession(input);
        }}
      />

      <ProceedingsModal
        open={proceedingsOpen}
        proceedings={proceedings}
        onClose={() => setProceedingsOpen(false)}
        onDownloadMarkdown={() => {
          void handleDownloadMarkdown();
        }}
        onStartSpinOff={(seedTopic) => {
          void handleStartSpinOff(seedTopic);
        }}
      />
    </div>
  );
}

interface TranscriptListProps {
  events: readonly StageEvent[];
  participantMap: ReadonlyMap<string, Participant>;
  bookmarkedIds: ReadonlySet<string>;
  replayEventId: string | null;
  onSelectReplay: (eventId: string) => void;
  onToggleBookmark: (eventId: string) => void;
}

function TranscriptList({
  events,
  participantMap,
  bookmarkedIds,
  replayEventId,
  onSelectReplay,
  onToggleBookmark,
}: TranscriptListProps) {
  if (events.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-4 text-center text-xs text-slate-500">
        아직 기록된 발언이 없습니다.
      </div>
    );
  }

  return (
    <div className="flex max-h-[640px] flex-col gap-2 overflow-y-auto rounded-2xl border border-slate-800 bg-slate-950/80 p-2.5">
      {events.map((event) => {
        const speaker = participantMap.get(event.speaker_id);
        const isBookmarked = bookmarkedIds.has(event.id);
        const isReplaying = replayEventId === event.id;
        return (
          <article
            key={event.id}
            className={`rounded-xl border p-2.5 text-xs transition-colors ${
              isReplaying
                ? "border-amber-400/70 bg-amber-400/10"
                : "border-slate-800 bg-slate-900/70 hover:border-slate-700"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onSelectReplay(event.id)}
                className="flex min-w-0 cursor-pointer flex-wrap items-center gap-1.5 text-left"
              >
                <span className="font-semibold text-white">
                  {speaker?.name ?? event.speaker_id}
                </span>
                {speaker ? (
                  <span className="rounded-full border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                    {ROLE_LABELS[speaker.role] ?? speaker.role}
                  </span>
                ) : null}
                <span className="rounded-full border border-sky-400/30 bg-sky-400/10 px-1.5 py-0.5 text-[10px] text-sky-300">
                  {SPEECH_ACT_LABELS[event.speech_act] ?? event.speech_act}
                </span>
              </button>
              <button
                type="button"
                aria-label={isBookmarked ? "북마크 해제" : "북마크 추가"}
                onClick={() => onToggleBookmark(event.id)}
                className={`cursor-pointer shrink-0 rounded px-1.5 py-0.5 text-[11px] ${
                  isBookmarked
                    ? "bg-amber-400/20 text-amber-300"
                    : "text-slate-500 hover:bg-slate-800 hover:text-slate-300"
                }`}
              >
                {isBookmarked ? "★" : "☆"}
              </button>
            </div>
            <p className="mt-1.5 leading-relaxed text-slate-200">{event.body}</p>
            {event.inner_thought ? (
              <p className="mt-1.5 rounded-lg bg-slate-950/70 px-2 py-1 text-[11px] italic text-slate-400">
                속마음: {event.inner_thought}
              </p>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}
