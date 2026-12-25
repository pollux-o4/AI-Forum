import type { Carried, Point } from "../protocol/board";
import { PointRow } from "./PointRow";

interface PointBoardProps {
  points: readonly Point[];
  /** 이어받은 지난 포럼. */
  carried?: Carried;
  /** 지금 말하고 있는 쟁점. */
  currentId?: string;
  nameOf: (id: string) => string;
  /** 쟁점이 마지막으로 움직인 발언. 아직 다루지 않았으면 없다. */
  eventOf: (point: Point) => string | undefined;
  replayId: string | null;
  onReplay: (eventId: string) => void;
}

/** 지금까지 무엇이 정리됐고 무엇이 남았는지. 읽던 자리가 움직이지 않도록 나온 순서를 지킨다. */
export function PointBoard(props: PointBoardProps) {
  const { points, carried, currentId, replayId } = props;
  const settled = points.filter(({ status }) => status === "settled").length;
  if (points.length === 0) {
    return (
      <p className="card py-10 text-center text-[0.9375rem] text-muted">
        발표가 시작되면 쟁점과 결론이 정리돼요.
      </p>
    );
  }
  return (
    <section aria-label="쟁점" className="flex flex-col gap-3">
      {carried ? (
        <dl className="flex flex-col gap-1 border-l-2 border-line pl-4 text-[0.9375rem] leading-relaxed [&_dt]:text-[0.8125rem] [&_dt]:text-muted">
          {carried.chosen ? (
            <div>
              <dt>지난 추천안</dt>
              <dd>{carried.chosen}</dd>
            </div>
          ) : null}
          {carried.outcome ? (
            <div>
              <dt>실행 결과</dt>
              <dd className="break-words">{carried.outcome}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      <div className="px-1">
        <p className="text-sm text-muted">
          쟁점 {points.length}개 중{" "}
          <b className="font-semibold text-label tabular-nums">{settled}개 정리됨</b>
        </p>
        <div aria-hidden="true" className="mt-2 h-1 overflow-hidden rounded-full bg-fill-strong">
          <div
            className="h-full origin-left rounded-full bg-good transition-transform duration-700 ease-soft"
            style={{ transform: `scaleX(${settled / points.length})` }}
          />
        </div>
      </div>
      <ol className="flex flex-col gap-2">
        {points.map((point) => {
          const event = point.moves ? props.eventOf(point) : undefined;
          const shown = event !== undefined && event === replayId;
          return (
            <li key={point.id} className="rounded-3xl bg-fill p-4 sm:p-5">
              <PointRow point={point} nameOf={props.nameOf} current={point.id === currentId}>
                {event ? (
                  <button
                    type="button"
                    aria-pressed={shown}
                    onClick={() => props.onReplay(event)}
                    className={`btn btn-plain -mb-2 -ml-3 self-start ${shown ? "text-accent" : ""}`}
                  >
                    발언 다시 보기
                    <span className="sr-only">: {point.title}</span>
                  </button>
                ) : null}
              </PointRow>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
