import type { Decision, DecisionOption } from "../protocol/forum";
import { Fold } from "../ui/Fold";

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

/** 비교와 확인할 것까지만 바로 보인다. 점수의 근거는 궁금한 사람만 펼친다. */
export function DecisionDetails({ decision }: { decision: Decision }) {
  const { options, criteria, flips, views = [], caveats = [], tied_ids: tied = [] } = decision;
  const best = options.find((option) => option.id === decision.recommended_id) ?? options[0];
  const optionTitle = (id: string) => options.find((option) => option.id === id)?.title ?? "";
  const criterionName = (id: string) => criteria.find((item) => item.id === id)?.name ?? "";
  const scoreOf = (option: DecisionOption, criterionId: string) =>
    option.scores.find((score) => score.criterion_id === criterionId);

  return (
    <div className="flex flex-col gap-3">
      <section className="flex flex-col gap-3 rounded-3xl bg-fill p-5">
        <h3 className="title">
          점수 비교 <span className="hint font-normal">5점 만점</span>
        </h3>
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
                모든 기준에서 ‘{optionTitle(option.dominated_by)}’보다 우수하지 않아요.
              </p>
            ) : null}
          </div>
        ))}
      </section>

      {caveats.length > 0 ? (
        <section className="rounded-3xl bg-fill p-5">
          <h3 className="title">결정 전에 확인할 것</h3>
          <ul className="mt-3 flex flex-col gap-2 text-[0.9375rem] leading-relaxed text-muted">
            {caveats.map((caveat) => (
              <li key={caveat}>{caveat}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <Fold card title="점수 근거">
        <section>
          <h4 className="text-sm font-semibold">추천이 바뀌는 조건</h4>
          {flips.length === 0 ? (
            <p className="hint mt-2">
              {tied.length > 0
                ? "점수가 같아서 기준 비중이 조금만 달라져도 추천이 바뀔 수 있어요."
                : "기준 하나의 비중만 변경해서는 추천이 바뀌지 않아요."}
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
                    ‘{optionTitle(flip.option_id)}’ 안이 더 적합해요.
                  </li>
                );
              })}
            </ul>
          )}
        </section>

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
        <Fold card title={`전문가 의견 ${views.length}개`}>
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
