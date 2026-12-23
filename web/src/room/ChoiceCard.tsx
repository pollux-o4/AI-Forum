import { useState } from "react";
import { DecisionView } from "../hud/DecisionView";
import { Dialog } from "../hud/Dialog";
import type { Decision } from "../protocol/decision";
import type { Ask } from "../protocol/room";

interface ChoiceCardProps {
  decision: Decision;
  plans: Ask["plans"];
  busy: boolean;
  nameOf: (id: string) => string;
  onChoose: (optionId: string) => void;
}

/** 추천 하나와 단추 하나. 다른 안은 비교해 보고 싶을 때만 펼친다. */
export function ChoiceCard({ decision, plans, busy, nameOf, onChoose }: ChoiceCardProps) {
  const [comparing, setComparing] = useState(false);
  const { options, recommended_id: bestId, tied_ids: tied = [] } = decision;
  const best = options.find((option) => option.id === bestId) ?? options[0];
  const jobs = plans?.[best.id] ?? [];
  return (
    <section className="animate-rise rounded-3xl bg-accent/10 p-4 sm:p-5">
      <p className="text-sm font-semibold text-accent">추천</p>
      <h3 className="mt-0.5 text-lg leading-snug font-bold tracking-[-0.02em]">{best.title}</h3>
      {best.summary ? (
        <p className="mt-1 text-[0.9375rem] leading-relaxed text-muted">{best.summary}</p>
      ) : null}
      {tied.length > 0 ? (
        <p className="mt-1 text-[0.9375rem] leading-relaxed text-muted">
          점수가 같은 안이 {tied.length}개 더 있습니다.
        </p>
      ) : null}
      {jobs.length > 0 ? (
        <ul aria-label="진행하면 할 일" className="mt-3 flex flex-col gap-1 text-sm text-muted">
          {jobs.map((job) => (
            <li key={`${job.to}-${job.title}`}>
              <b className="font-semibold text-label">{nameOf(job.to)}</b> {job.title}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => onChoose(best.id)}
          className="btn btn-primary max-sm:flex-1"
        >
          이대로 진행
        </button>
        <button type="button" onClick={() => setComparing(true)} className="btn">
          다른 안과 비교
        </button>
      </div>
      {comparing ? (
        <Dialog
          title={decision.topic}
          eyebrow="누르면 그 안으로 진행합니다"
          onClose={() => setComparing(false)}
        >
          <ul aria-label="고를 수 있는 안" className="mb-6 flex flex-col gap-2">
            {options.map((option) => (
              <li key={option.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onChoose(option.id)}
                  className="choice flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2.5"
                >
                  <span className="min-w-0">
                    <b className="block font-semibold">{option.title}</b>
                    <span className="block text-sm leading-relaxed text-muted">
                      {option.summary}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-semibold text-accent">
                    {option.id === best.id ? "추천" : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <DecisionView decision={decision} />
        </Dialog>
      ) : null}
    </section>
  );
}
