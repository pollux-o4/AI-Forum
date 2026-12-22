import { useState } from "react";
import type { HigherOrderAnswer } from "../protocol/forum";
import { Icon } from "../ui/Icon";

/** 이보다 길면 접어 두고, 질문 목록을 훑는 흐름을 끊지 않는다. */
const FOLD_LENGTH = 110;

export function AnswerView({ answer, speaker }: { answer: HigherOrderAnswer; speaker: string }) {
  const [open, setOpen] = useState(false);
  const details = [
    ["통념 점검", answer.convention_audit],
    ["얻는 것과 잃는 것", answer.tradeoff_analysis],
  ] as const;
  const folds = answer.elevated_synthesis.length > FOLD_LENGTH || details.some(([, text]) => text);
  return (
    <div className="mt-3 rounded-2xl bg-fill p-4 text-[0.9375rem] leading-[1.7]">
      <p className="text-[0.8125rem] font-semibold text-good">{speaker}의 답변</p>
      <p className={`mt-1 ${folds && !open ? "line-clamp-2" : ""}`}>{answer.elevated_synthesis}</p>
      {open
        ? details.map(([label, text]) =>
            text ? (
              <p key={label} className="animate-rise mt-3">
                <span className="block text-[0.8125rem] font-semibold text-accent">{label}</span>
                {text}
              </p>
            ) : null,
          )
        : null}
      {folds ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="btn btn-plain -mb-2 -ml-3"
        >
          {open ? "접기" : "답변 더 보기"}
          <span
            className={`transition-transform duration-300 ease-soft ${open ? "rotate-180" : ""}`}
          >
            <Icon name="chevron" size={16} />
          </span>
        </button>
      ) : null}
    </div>
  );
}
