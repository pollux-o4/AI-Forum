import { type CSSProperties, useEffect, useState } from "react";
import {
  type ForumStage,
  type InterventionKind,
  VENUE_CATALOG,
  type VenueTheme,
} from "../protocol/forum";
import { Composer } from "../ui/Composer";
import { Icon } from "../ui/Icon";
import { Segmented } from "../ui/Segmented";

interface InterventionBarProps {
  venue: VenueTheme;
  toneLevel: number;
  disabled: boolean;
  onVenueChange: (venue: VenueTheme) => void;
  onToneCommit: (level: number) => void;
  onIntervene: (kind: InterventionKind, content?: string) => void;
  onInsertPhase: (stage: ForumStage, title: string) => void;
}

const WAYS = [
  { id: "user_speech", label: "직접 발언", placeholder: "무대에서 하고 싶은 말" },
  { id: "inject_issue", label: "쟁점 던지기", placeholder: "연사들이 다툴 쟁점" },
] as const;

const VENUES = VENUE_CATALOG.map(({ id, shortName, accent }) => ({
  id,
  label: (
    <>
      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accent }} />
      {shortName}
    </>
  ),
}));

/** 적던 말은 방식을 바꿔도 남는다. */
function StepIn({ disabled, onIntervene }: Pick<InterventionBarProps, "disabled" | "onIntervene">) {
  const [way, setWay] = useState<(typeof WAYS)[number]["id"]>("user_speech");
  const placeholder = WAYS.find((item) => item.id === way)?.placeholder ?? "";
  return (
    <section className="card flex flex-col gap-3">
      <h2 className="title">토론에 끼어들기</h2>
      <Segmented
        label="끼어드는 방식"
        options={WAYS}
        value={way}
        onChange={setWay}
        disabled={disabled}
      />
      <Composer
        label={placeholder}
        placeholder={placeholder}
        submitLabel="보내기"
        disabled={disabled}
        onSubmit={(content) => onIntervene(way, content)}
      />
    </section>
  );
}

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
      : `${Math.abs(draft) > MAX / 2 ? "아주" : "조금"} ${draft > 0 ? "열띠게" : "차분하게"}`;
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
        <span>열띠게</span>
      </div>
    </section>
  );
}

export function InterventionBar(props: InterventionBarProps) {
  const { disabled, onIntervene, onInsertPhase } = props;
  const additions = [
    {
      icon: "guest",
      label: "연사 더 부르기",
      detail: "새로운 관점을 가진 연사를 부릅니다",
      run: () => onIntervene("summon_guest"),
    },
    {
      icon: "present",
      label: "발표 추가",
      detail: "근거를 보충하는 순서를 넣습니다",
      run: () => onInsertPhase("presentation", "보충 발표"),
    },
    {
      icon: "panel",
      label: "토론 한 번 더",
      detail: "한 번 더 맞붙는 순서를 넣습니다",
      run: () => onInsertPhase("panel", "두 번째 토론"),
    },
  ] as const;
  return (
    <div className="flex flex-col gap-3">
      <StepIn disabled={disabled} onIntervene={onIntervene} />
      <ToneSlider level={props.toneLevel} disabled={disabled} onCommit={props.onToneCommit} />
      <section aria-label="순서 더하기" className="card row-divided py-1! sm:py-2!">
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
