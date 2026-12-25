import { lazy, Suspense, useEffect, useState } from "react";
import type { Decision } from "../protocol/decision";
import type { Ask } from "../protocol/room";

const loadCompare = () => import("./CompareDialog");
const CompareDialog = lazy(() => loadCompare().then((m) => ({ default: m.CompareDialog })));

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
  // 추천이 보인 뒤 미리 받아, 비교를 누르면 바로 열린다.
  useEffect(() => void loadCompare(), []);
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
          동점인 안이 {tied.length}개 더 있어요.
        </p>
      ) : null}
      {jobs.length > 0 ? (
        <ul aria-label="진행할 업무" className="mt-3 flex flex-col gap-1 text-sm text-muted">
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
          추천안으로 진행
        </button>
        <button type="button" onClick={() => setComparing(true)} className="btn">
          다른 안과 비교
        </button>
      </div>
      <Suspense fallback={null}>
        {comparing ? (
          <CompareDialog
            decision={decision}
            bestId={best.id}
            busy={busy}
            onChoose={onChoose}
            onClose={() => setComparing(false)}
          />
        ) : null}
      </Suspense>
    </section>
  );
}
