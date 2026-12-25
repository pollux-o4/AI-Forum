import type { SpeechAct } from "../protocol/forum";
import { SPEECH_ACT_LABELS } from "../protocol/labels";
import { Avatar } from "../ui/Avatar";

/** 부딪히는 말, 근거를 대는 말, 모으는 말만 색으로 구분한다. */
const TONES: Partial<Record<SpeechAct, string>> = {
  rebuttal: "text-alert",
  evidence: "text-info",
  question: "text-info",
  synthesis: "text-good",
  concession: "text-good",
  answer: "text-good",
};

interface SpeakerLineProps {
  name: string;
  act: SpeechAct;
  /** 어떤 관점의 연사인지. */
  view?: string;
}

export function SpeakerLine({ name, act, view }: SpeakerLineProps) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <Avatar name={name} />
      <span className="min-w-0">
        <span className="flex items-baseline gap-2">
          <span className="title">{name}</span>
          <span className={`text-sm font-medium ${TONES[act] ?? "text-muted"}`}>
            {SPEECH_ACT_LABELS[act]}
          </span>
        </span>
        {view ? (
          <span className="block truncate text-[0.8125rem] leading-tight text-muted">{view}</span>
        ) : null}
      </span>
    </span>
  );
}
