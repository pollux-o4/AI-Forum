import { type CSSProperties, useEffect, useState } from "react";
import { type ForumStage, VENUE_CATALOG, type VenueTheme } from "../protocol/forum";
import { Icon } from "../ui/Icon";
import { Segmented } from "../ui/Segmented";

interface InterventionBarProps {
  venue: VenueTheme;
  toneLevel: number;
  disabled: boolean;
  onVenueChange: (venue: VenueTheme) => void;
  onToneCommit: (level: number) => void;
  onSummonGuest: () => void;
  onInsertPhase: (stage: ForumStage, title: string) => void;
}

const VENUES = VENUE_CATALOG.map(({ id, shortName, accent }) => ({
  id,
  label: (
    <>
      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accent }} />
      {shortName}
    </>
  ),
}));

const MIN = -50;
const MAX = 50;
const percent = (level: number) => ((level - MIN) / (MAX - MIN)) * 100;

/** 끄는 동안에는 화면 값만 바꾸고, 손을 뗐을 때 한 번만 확정한다. */
function ToneSlider({
  level,
  disabled,
  onCommit,
}: {
  level: number;
  disabled: boolean;
  onCommit: (level: number) => void;
}) {
  const [draft, setDraft] = useState(level);
  useEffect(() => setDraft(level), [level]);
  const commit = () => onCommit(draft);
  const reading =
    draft === 0
      ? "보통"
      : `${Math.abs(draft) > MAX / 2 ? "매우" : "조금"} ${draft > 0 ? "활발하게" : "차분하게"}`;
  const fill = {
    "--from": `${Math.min(50, percent(draft))}%`,
    "--to": `${Math.max(50, percent(draft))}%`,
  } as CSSProperties;
  return (
    <section className="card">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="title">토론 분위기</h2>
        <span className="text-sm font-medium text-accent">{reading}</span>
      </div>
      <input
        type="range"
        min={MIN}
        max={MAX}
        step={5}
        value={draft}
        disabled={disabled}
        aria-label="토론 분위기"
        aria-valuetext={reading}
        onChange={(event) => setDraft(Number(event.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
        style={fill}
        className="slider mt-3"
      />
      <div aria-hidden="true" className="hint mt-1 flex justify-between">
        <span>차분하게</span>
        <span>활발하게</span>
      </div>
    </section>
  );
}

/** 드물게 바꾸는 진행 설정. */
export function InterventionBar(props: InterventionBarProps) {
  const { disabled, onInsertPhase } = props;
  const additions = [
    {
      icon: "guest",
      label: "연사 추가",
      detail: "새로운 관점의 연사를 초대해요",
      run: props.onSummonGuest,
    },
    {
      icon: "present",
      label: "발표 추가",
      detail: "근거를 보충하는 순서를 추가해요",
      run: () => onInsertPhase("presentation", "보충 발표"),
    },
    {
      icon: "panel",
      label: "토론 추가",
      detail: "토론 순서를 한 번 더 추가해요",
      run: () => onInsertPhase("panel", "추가 토론"),
    },
  ] as const;
  return (
    <div className="flex flex-col gap-3">
      <ToneSlider level={props.toneLevel} disabled={disabled} onCommit={props.onToneCommit} />
      <section aria-label="순서 추가" className="card row-divided py-1! sm:py-2!">
        {additions.map((item) => (
          <div key={item.label} className="flex items-center gap-3.5 py-3">
            <span className="text-accent">
              <Icon name={item.icon} size={22} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[0.9375rem] font-medium">{item.label}</span>
              <span className="hint block">{item.detail}</span>
            </span>
            <button
              type="button"
              disabled={disabled}
              aria-label={item.label}
              onClick={item.run}
              className="btn btn-icon"
            >
              <Icon name="plus" />
            </button>
          </div>
        ))}
      </section>
      <section className="card flex flex-col gap-3">
        <h2 className="title">무대</h2>
        <Segmented
          label="무대 장소"
          options={VENUES}
          value={props.venue}
          onChange={props.onVenueChange}
        />
      </section>
    </div>
  );
}
