import type { ReactNode } from "react";
import type { Decision, DecisionOption } from "../protocol/forum";
import { Icon } from "../ui/Icon";

const MAX_SCORE = 5;
const percent = (share: number) => `${Math.round(share * 100)}%`;

/** 점수 막대. 숫자를 함께 적어 길이와 색에만 기대지 않는다. */
function Bar({
  label,
  value,
  shown,
  best,
}: {
  label: string;
  value: number;
  shown: string;
  best: boolean;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_6rem_2rem] items-center gap-3 text-sm sm:grid-cols-[minmax(0,1fr)_10rem_2rem]">
      <span className={best ? "font-semibold text-label" : "text-muted"}>{label}</span>
      <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-fill-strong">
        <span
          className={`block h-full rounded-full ${best ? "bg-accent" : "bg-muted"}`}
          style={{ width: `${(value / MAX_SCORE) * 100}%` }}
        />
      </span>
      <span className="text-right text-label tabular-nums">{shown}</span>
    </div>
  );
}

function Fold({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group rounded-3xl bg-fill p-5">
      <summary className="title flex cursor-pointer list-none items-center justify-between">
        {title}
        <span className="text-faint transition-transform duration-300 ease-soft group-open:rotate-180">
          <Icon name="chevron" />
        </span>
      </summary>
      <div className="mt-4 flex flex-col gap-5">{children}</div>
    </details>
  );
}

/** 결론 → 비교 → 바뀌는 조건 → 근거 순으로, 필요한 만큼만 펼쳐 본다. */
export function DecisionView({ decision }: { decision: Decision }) {
  const { options, criteria, flips, views = [], caveats = [], tied_ids: tied = [] } = decision;
  const best = options.find((option) => option.id === decision.recommended_id) ?? options[0];
  const optionTitle = (id: string) => options.find((option) => option.id === id)?.title ?? "";
  const criterionName = (id: string) => criteria.find((item) => item.id === id)?.name ?? "";
  const scoreOf = (option: DecisionOption, criterionId: string) =>
    option.scores.find((score) => score.criterion_id === criterionId);

  return (
    <div className="flex flex-col gap-3">
      <section className="rounded-3xl bg-accent/10 p-5 sm:p-6">
        <p className="text-sm font-semibold text-accent">추천</p>
        <h3 className="mt-1 text-xl leading-snug font-bold tracking-[-0.02em]">{best.title}</h3>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted">{best.summary}</p>
        {tied.length > 0 ? (
          <p className="mt-3 text-[0.9375rem] leading-relaxed font-medium">
            ‘{tied.map(optionTitle).join("’, ‘")}’ 안과 점수가 같습니다. 더 중요하게 보는 기준으로
            고르세요.
          </p>
        ) : null}
      </section>

      <section className="flex flex-col gap-3 rounded-3xl bg-fill p-5">
        <h3 className="title">종합 점수</h3>
        {options.map((option) => (
          <div key={option.id}>
            <Bar
              label={option.title}
              value={option.total}
              shown={option.total.toFixed(1)}
              best={option === best}
            />
            {option.dominated_by ? (
              <p className="hint mt-1">
                모든 기준에서 ‘{optionTitle(option.dominated_by)}’보다 낫지 않습니다.
              </p>
            ) : null}
          </div>
        ))}
      </section>

      <section className="rounded-3xl bg-fill p-5">
        <h3 className="title">추천이 바뀌는 조건</h3>
        {flips.length === 0 ? (
          <p className="hint mt-2">
            {tied.length > 0
              ? "점수가 같아, 기준의 비중이 조금만 달라져도 바뀔 수 있습니다."
              : "기준 하나의 비중을 바꿔서는 추천이 달라지지 않습니다."}
          </p>
        ) : (
          <ul className="mt-3 flex flex-col gap-3 text-[0.9375rem] leading-relaxed text-muted">
            {flips.map((flip) => {
              const more = flip.to_share > flip.from_share;
              return (
                <li key={flip.criterion_id}>
                  <b className="font-semibold text-label">{criterionName(flip.criterion_id)}</b>
                  {more ? " 비중을 더 높게 보면 " : " 비중을 더 낮게 보면 "}
                  <span className="whitespace-nowrap tabular-nums">
                    ({percent(flip.from_share)} → {percent(flip.to_share)})
                  </span>{" "}
                  ‘{optionTitle(flip.option_id)}’ 쪽이 낫습니다.
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {caveats.length > 0 ? (
        <section className="rounded-3xl bg-fill p-5">
          <h3 className="title">확인이 필요한 점</h3>
          <ul className="mt-3 flex flex-col gap-2 text-[0.9375rem] leading-relaxed text-muted">
            {caveats.map((caveat) => (
              <li key={caveat}>{caveat}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <Fold title="기준별 비교">
        {criteria.map((criterion) => (
          <section key={criterion.id}>
            <h4 className="mb-2 flex justify-between gap-3 text-sm font-semibold">
              {criterion.name}
              <span className="font-normal text-faint">비중 {percent(criterion.weight)}</span>
            </h4>
            {options.map((option) => {
              const score = scoreOf(option, criterion.id);
              return score ? (
                <div key={option.id} className="py-1">
                  <Bar
                    label={option.title}
                    value={score.score}
                    shown={`${score.score}`}
                    best={option === best}
                  />
                  <p className="hint mt-0.5">{score.reason}</p>
                </div>
              ) : null;
            })}
          </section>
        ))}
      </Fold>

      {views.length > 0 ? (
        <Fold title={`전문가 의견 ${views.length}개`}>
          {views.map((view) => (
            <section key={view.lens}>
              <h4 className="text-sm font-semibold">{view.lens}</h4>
              <p className="mt-1 text-[0.9375rem] leading-relaxed text-muted">{view.summary}</p>
            </section>
          ))}
        </Fold>
      ) : null}
    </div>
  );
}
