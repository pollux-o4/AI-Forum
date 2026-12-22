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

export function SpeakerLine({ name, act }: { name: string; act: SpeechAct }) {
  return (
    <span className="flex items-center gap-2.5">
      <Avatar name={name} />
      <span className="title">{name}</span>
      <span className={`text-sm font-medium ${TONES[act] ?? "text-muted"}`}>
        {SPEECH_ACT_LABELS[act]}
      </span>
    </span>
  );
}
