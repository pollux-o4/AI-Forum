import { motion } from "motion/react";
import type { ForumBlueprint, ForumStage, PerfTelemetry, StageEvent } from "../protocol/forum";

export function computeForumHeat(events: readonly StageEvent[]): number {
  let heat = 20;
  for (const event of events) {
    heat += event.choreography?.heat_delta ?? 0;
  }
  return Math.max(0, Math.min(100, Math.round(heat)));
}

export function formatSyncStatus(status: string): string {
  switch (status) {
    case "connected":
    case "live":
    case "online":
      return "실시간";
    case "reconnecting":
    case "syncing":
      return "재동기화";
    default:
      return "오프라인";
  }
}

interface TimelineBarProps {
  blueprint: ForumBlueprint;
  currentPhaseIndex: number;
  events: readonly StageEvent[];
  bookmarkedIds: ReadonlySet<string>;
  replayEventId: string | null;
  syncStatus: string;
  telemetry: PerfTelemetry;
  onInsertPhase: (stage: ForumStage, title: string) => void;
  onSelectReplay: (eventId: string) => void;
  onExitReplay: () => void;
  onToggleBookmark: (eventId: string) => void;
}

export function TimelineBar({
  blueprint,
  currentPhaseIndex,
  events,
  bookmarkedIds,
  replayEventId,
  syncStatus,
  telemetry,
  onInsertPhase,
  onSelectReplay,
  onExitReplay,
  onToggleBookmark,
}: TimelineBarProps) {
  const heat = computeForumHeat(events);
  const syncLabel = formatSyncStatus(syncStatus);
  const syncTone =
    syncLabel === "실시간"
      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
      : syncLabel === "재동기화"
        ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
        : "border-rose-500/40 bg-rose-500/10 text-rose-300";

  return (
    <section
      aria-label="의정 타임라인 및 상태 바"
      className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-950/90 p-3 text-slate-100 shadow-lg"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pb-1">
          {blueprint.phases.map((phase, idx) => {
            const isCompleted = idx < currentPhaseIndex;
            const isActive = idx === currentPhaseIndex;
            return (
              <div key={phase.id} className="flex shrink-0 items-center gap-2">
                <div
                  className={`flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    isActive
                      ? "border-amber-400/70 bg-amber-400/15 text-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.25)]"
                      : isCompleted
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                        : "border-slate-700 bg-slate-900/70 text-slate-400"
                  }`}
                >
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-slate-900 text-[10px]">
                    {isCompleted ? "✓" : idx + 1}
                  </span>
                  <span>{phase.title}</span>
                </div>
                {idx < blueprint.phases.length - 1 ? (
                  <span className="text-xs text-slate-600">→</span>
                ) : null}
              </div>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => onInsertPhase("presentation", "보충 발표")}
            className="cursor-pointer rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-amber-400/60 hover:text-amber-300"
          >
            + 보충 발표
          </button>
          <button
            type="button"
            onClick={() => onInsertPhase("panel", "2차 패널")}
            className="cursor-pointer rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-amber-400/60 hover:text-amber-300"
          >
            + 2차 패널
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-2">
        <div className="flex min-w-[200px] flex-1 items-center gap-2.5">
          <span className="shrink-0 text-[11px] font-medium text-slate-400">쟁점 열기</span>
          <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 via-orange-400 to-rose-500"
              initial={false}
              animate={{ width: `${heat}%` }}
              transition={{ type: "spring", stiffness: 260, damping: 28 }}
            />
          </div>
          <span className="w-8 shrink-0 text-right font-mono text-xs font-semibold text-amber-300">
            {heat}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${syncTone}`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            {syncLabel}
          </span>
          <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 font-mono text-[11px] text-slate-300">
            {telemetry.fps} FPS · {telemetry.p95Ms.toFixed(1)}ms · {telemetry.qualityTier}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 border-t border-slate-800/80 pt-2">
        <span className="shrink-0 text-[11px] font-medium text-slate-400">리플레이</span>
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-0.5">
          {events.length === 0 ? (
            <span className="text-[11px] text-slate-500">아직 기록된 발언 이벤트가 없습니다.</span>
          ) : (
            events.map((event) => {
              const isSelected = replayEventId === event.id;
              const isBookmarked = bookmarkedIds.has(event.id);
              return (
                <div
                  key={event.id}
                  className={`flex shrink-0 items-center rounded-full border text-[11px] transition-colors ${
                    isSelected
                      ? "border-amber-400 bg-amber-400/20 text-amber-200"
                      : "border-slate-700 bg-slate-900/80 text-slate-300 hover:border-slate-500"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectReplay(event.id)}
                    className="cursor-pointer px-2.5 py-0.5"
                    title={event.summary}
                  >
                    #{event.seq} {event.speech_act}
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleBookmark(event.id)}
                    aria-label={isBookmarked ? "북마크 해제" : "북마크 추가"}
                    className={`cursor-pointer pr-2 text-xs ${
                      isBookmarked ? "text-amber-400" : "text-slate-500 hover:text-amber-300"
                    }`}
                  >
                    {isBookmarked ? "★" : "☆"}
                  </button>
                </div>
              );
            })
          )}
        </div>
        {replayEventId ? (
          <button
            type="button"
            onClick={onExitReplay}
            className="shrink-0 cursor-pointer rounded-full border border-amber-400/60 bg-amber-400/15 px-3 py-0.5 text-[11px] font-semibold text-amber-300 transition-colors hover:bg-amber-400/25"
          >
            라이브 복귀
          </button>
        ) : null}
      </div>
    </section>
  );
}
