import { type FormEvent, useEffect, useState } from "react";
import {
  type ForumStage,
  type InterventionKind,
  VENUE_CATALOG,
  type VenueTheme,
} from "../protocol/forum";

interface InterventionBarProps {
  venue: VenueTheme;
  toneLevel: number;
  disabled: boolean;
  onVenueChange: (venue: VenueTheme) => void;
  onToneCommit: (level: number) => void;
  onIntervene: (kind: InterventionKind, content?: string) => void;
  onInsertPhase: (stage: ForumStage, title: string) => void;
}

interface PromptProps {
  label: string;
  placeholder: string;
  disabled: boolean;
  onSubmit: (content: string) => void;
}

function Prompt({ label, placeholder, disabled, onSubmit }: PromptProps) {
  const [draft, setDraft] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const content = draft.trim();
    if (!content) return;
    onSubmit(content);
    setDraft("");
  };
  return (
    <form onSubmit={submit} className="flex gap-2">
      <input
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        disabled={disabled}
        className="field flex-1"
      />
      <button type="submit" disabled={disabled || !draft.trim()} className="btn btn-accent w-24">
        {label}
      </button>
    </form>
  );
}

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
  return (
    <label className="flex min-h-9 items-center gap-2 text-xs text-slate-300">
      <span className="shrink-0 font-medium">논조</span>
      <span className="shrink-0 text-slate-400">차분하게</span>
      <input
        type="range"
        min={-50}
        max={50}
        step={5}
        value={draft}
        disabled={disabled}
        aria-label="논조"
        aria-valuetext={
          draft === 0 ? "보통" : `${draft > 0 ? "도발적으로" : "차분하게"} ${Math.abs(draft)}`
        }
        onChange={(event) => setDraft(Number(event.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
        className="h-6 min-w-0 flex-1 cursor-pointer accent-amber-400"
      />
      <span className="shrink-0 text-slate-400">도발적으로</span>
    </label>
  );
}

export function InterventionBar(props: InterventionBarProps) {
  const { disabled, onIntervene, onInsertPhase } = props;
  return (
    <section aria-label="사회자 도구" className="panel flex flex-col gap-3">
      <h2 className="panel-title">사회자 도구</h2>
      <Prompt
        label="쟁점 던지기"
        placeholder="토론할 쟁점을 적어 주세요"
        disabled={disabled}
        onSubmit={(content) => onIntervene("inject_issue", content)}
      />
      <Prompt
        label="직접 발언"
        placeholder="내가 할 말을 적어 주세요"
        disabled={disabled}
        onSubmit={(content) => onIntervene("user_speech", content)}
      />
      <ToneSlider level={props.toneLevel} disabled={disabled} onCommit={props.onToneCommit} />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => onIntervene("summon_guest")}
          className="btn flex-1"
        >
          패널 초대
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onInsertPhase("presentation", "보충 발표")}
          className="btn flex-1"
        >
          발표 추가
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onInsertPhase("panel", "2차 패널")}
          className="btn flex-1"
        >
          패널 토의 추가
        </button>
      </div>
      <fieldset className="flex flex-wrap gap-2 border-t border-slate-800 pt-3">
        <legend className="sr-only">무대 장소</legend>
        {VENUE_CATALOG.map((venue) => (
          <button
            key={venue.id}
            type="button"
            aria-pressed={props.venue === venue.id}
            onClick={() => props.onVenueChange(venue.id)}
            className="btn flex-1"
          >
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: venue.accent }} />
            {venue.shortName}
          </button>
        ))}
      </fieldset>
    </section>
  );
}
