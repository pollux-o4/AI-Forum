import type { Carried } from "../protocol/board";

/** 지난 포럼에서 이어받은 것. */
export function CarriedNote({ carried: { chosen, outcome } }: { carried: Carried }) {
  return (
    <dl className="flex flex-col gap-1 border-l-2 border-line pl-4 text-[0.9375rem] leading-relaxed [&_dt]:text-[0.8125rem] [&_dt]:text-muted">
      {chosen ? (
        <div>
          <dt>지난 추천안</dt>
          <dd>{chosen}</dd>
        </div>
      ) : null}
      {outcome ? (
        <div>
          <dt>실행 결과</dt>
          <dd className="break-words">{outcome}</dd>
        </div>
      ) : null}
    </dl>
  );
}
