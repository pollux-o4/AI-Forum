import type { ForumBlueprint, StageEvent } from "../protocol/forum";
import { computeForumHeat } from "../protocol/heat";

interface TimelineBarProps {
  blueprint: ForumBlueprint;
  currentPhaseIndex: number;
  events: readonly StageEvent[];
}

export function TimelineBar({ blueprint, currentPhaseIndex, events }: TimelineBarProps) {
  const heat = computeForumHeat(events);
  return (
    <section aria-label="진행 단계" className="panel flex flex-col gap-3">
      <ol className="flex flex-wrap items-center gap-1.5">
        {blueprint.phases.map((phase, index) => {
          const done = index < currentPhaseIndex;
          const active = index === currentPhaseIndex;
          const tone = active
            ? "border-amber-400 bg-amber-400/15 text-amber-200"
            : done
              ? "border-emerald-500/40 text-emerald-300"
              : "text-slate-400";
          return (
            <li
              key={phase.id}
              aria-current={active ? "step" : undefined}
              className={`chip ${tone}`}
            >
              <span aria-hidden="true">{done ? "✓" : index + 1}</span>
              {phase.title}
            </li>
          );
        })}
      </ol>
      <div className="flex items-center gap-2 text-xs text-slate-300">
        <span className="shrink-0 font-medium">토론 열기</span>
        {/* biome-ignore lint/a11y/useSemanticElements: 기본 meter는 transform 전환을 줄 수 없다. */}
        <div
          role="meter"
          aria-label="토론 열기"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={heat}
          className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800"
        >
          <div
            className="h-full w-full origin-left rounded-full bg-gradient-to-r from-amber-500 to-rose-500 transition-transform duration-300 ease-out"
            style={{ transform: `scaleX(${heat / 100})` }}
          />
        </div>
        <span className="w-7 text-right font-semibold text-amber-300 tabular-nums">{heat}</span>
      </div>
    </section>
  );
}
