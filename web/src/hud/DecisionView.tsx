import type { Decision } from "../protocol/forum";
import { DecisionDetails } from "./DecisionDetails";

/** 결론이 먼저, 그다음이 비교와 근거다. */
export function DecisionView({ decision }: { decision: Decision }) {
  const { options, tied_ids: tied = [] } = decision;
  const best = options.find((option) => option.id === decision.recommended_id) ?? options[0];
  const tiedTitles = options.filter(({ id }) => tied.includes(id)).map(({ title }) => title);
  return (
    <div className="flex flex-col gap-3">
      <section className="rounded-3xl bg-accent/10 p-5 sm:p-6">
        <p className="text-sm font-semibold text-accent">추천안</p>
        <h3 className="mt-1 text-xl leading-snug font-bold tracking-[-0.02em]">{best.title}</h3>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted">{best.summary}</p>
        {tiedTitles.length > 0 ? (
          <p className="mt-3 text-[0.9375rem] leading-relaxed font-medium">
            ‘{tiedTitles.join("’, ‘")}’ 안과 점수가 같아요. 더 중요한 기준으로 선택하세요.
          </p>
        ) : null}
      </section>
      <DecisionDetails decision={decision} />
    </div>
  );
}
