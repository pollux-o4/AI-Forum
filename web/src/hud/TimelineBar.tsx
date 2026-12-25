import { FORUM_STAGES, type ForumBlueprint, type StageEvent } from "../protocol/forum";
import { computeForumHeat, heatWord } from "../protocol/heat";
import { STAGE_LABELS } from "../protocol/labels";
import { Icon } from "../ui/Icon";

interface TimelineBarProps {
  /** 아직 불러오지 못했으면 비워 두고, 같은 높이의 자리만 지킨다. */
  blueprint?: ForumBlueprint;
  currentPhaseIndex: number;
  events: readonly StageEvent[];
}

const PLACEHOLDER = FORUM_STAGES.map((id) => ({ id, title: STAGE_LABELS[id] }));

function HeatMeter({ heat }: { heat: number }) {
  return (
    <div
      className="flex shrink-0 items-center gap-1.5 text-[0.8125rem] text-muted"
      title="토론 온도"
    >
      <span className="text-accent">
        <Icon name="flame" filled size={16} />
      </span>
      {/* biome-ignore lint/a11y/useSemanticElements: 기본 meter는 transform 전환을 줄 수 없다. */}
      <div
        role="meter"
        aria-label="토론 온도"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={heat}
        aria-valuetext={heatWord(heat)}
        className="h-1 w-14 overflow-hidden rounded-full bg-fill-strong"
      >
        <div
          className="h-full origin-left rounded-full bg-linear-to-r from-accent to-alert transition-transform duration-700 ease-soft"
          style={{ transform: `scaleX(${heat / 100})` }}
        />
      </div>
      <span aria-hidden="true" className="w-15 text-right font-medium text-label">
        {heatWord(heat)}
      </span>
    </div>
  );
}

/** 지금 어디쯤인지 한 줄로 보여 준다. 좁은 화면에서는 현재 단계의 이름만 남긴다. */
export function TimelineBar({ blueprint, currentPhaseIndex, events }: TimelineBarProps) {
  const phases = blueprint?.phases ?? PLACEHOLDER;
  const current = phases[currentPhaseIndex];
  return (
    <section
      aria-label="진행 단계"
      className={`flex shrink-0 flex-wrap items-start justify-between gap-x-6 gap-y-2 px-1 ${blueprint ? "" : "invisible"}`}
    >
      <p aria-hidden="true" className="text-sm font-semibold sm:hidden">
        {current ? current.title : "모든 순서를 완료했어요"}
        {current ? (
          <span className="ml-1.5 font-medium text-faint tabular-nums">
            {currentPhaseIndex + 1}/{phases.length}
          </span>
        ) : null}
      </p>
      <ol className="flex min-w-0 gap-1.5 max-sm:order-last max-sm:basis-full sm:flex-1">
        {phases.map((phase, index) => {
          const done = index < currentPhaseIndex;
          const active = index === currentPhaseIndex;
          return (
            <li
              key={phase.id}
              aria-current={active ? "step" : undefined}
              className="min-w-0 flex-1"
            >
              <span className="block h-1 overflow-hidden rounded-full bg-fill-strong">
                <span
                  className={`block h-full origin-left rounded-full transition-transform duration-700 ease-soft ${active ? "bg-accent" : "bg-muted"} ${done || active ? "" : "scale-x-0"}`}
                />
              </span>
              <span
                className={`mt-1.5 block truncate text-[0.8125rem] max-sm:sr-only ${active ? "font-semibold text-accent" : done ? "text-muted" : "text-faint"}`}
              >
                {phase.title}
                {done ? <span className="sr-only"> 완료</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
      <HeatMeter heat={computeForumHeat(events)} />
    </section>
  );
}
