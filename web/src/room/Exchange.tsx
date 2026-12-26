import type { Ask, Job, OwnerAct } from "../protocol/room";
import { Fold } from "../ui/Fold";
import type { AskProps } from "./Discussion";
import { JobRow } from "./JobRow";
import { PendingLine } from "./PendingLine";
import { Troubles } from "./Troubles";
import { VoiceLine } from "./VoiceLine";

/** 화면 낭독기에 알리는 지금 상태. 눈으로는 말과 업무에서 보인다. */
function statusOf(ask: Ask): string {
  if (ask.stopped) return "중단됨";
  if (ask.stuck) return "답을 받지 못했어요";
  if (ask.stage === "closed") return "완료";
  if (ask.jobs?.some(({ status }) => status === "blocked")) return "도움이 필요해요";
  return ask.stage === "lead" ? "답을 준비하는 중" : "작업 중";
}

/** 말을 받은 AI의 답. 혼자 답하면 말 한마디, 나눠 하면 누가 무엇을 하는지와 합친 결과다(FORUM-017). */
export function Exchange(props: AskProps) {
  const { ask, ais, names, busy } = props;
  const act = (kind: OwnerAct["kind"], rest: Partial<OwnerAct> = {}) =>
    props.onAct({ kind, ask: ask.seq, ...rest });
  const lead = ais.find((ai) => ai.id === ask.lead);
  const jobs = ask.jobs ?? [];
  const parts = jobs.filter((job) => !job.combines);
  const whole = jobs.find((job) => job.combines);
  const shared = Boolean(ask.says);
  const done = parts.filter(({ status }) => status === "done").length;
  const running = ask.stage !== "closed" && !ask.stuck;
  const row = (job: Job, answer: boolean) => {
    const index = jobs.indexOf(job) + 1;
    return (
      <JobRow
        key={index}
        job={job}
        hideTitle={answer}
        name={names[job.to]}
        ais={ais}
        now={props.now}
        busy={busy}
        onRead={props.onRead}
        fileHref={props.fileHref}
        alone
        onConfirm={() => act("confirm", { job: index })}
        onRetry={() => act("retry", { job: index })}
        onRedo={(body) => act("redo", { job: index, body })}
        onHandOff={(to) => act("hand_off", { job: index, to })}
      />
    );
  };
  /** 누가 무엇을 맡는지 알린 말. 결과가 나오면 지난 계획이라 함께 접는다. */
  const plan = ask.says ? <VoiceLine name={names[ask.says.ai]} gist={ask.says.gist} /> : null;
  const combining = whole?.status === "assigned" ? ais.find((ai) => ai.id === whole.to) : undefined;
  return (
    <section aria-label={ask.text} className="flex flex-col gap-4">
      <p role="status" className={ask.stopped ? "text-sm text-muted" : "sr-only"}>
        {statusOf(ask)}
      </p>
      {ask.stage === "lead" && lead && !ask.stuck ? (
        <PendingLine ai={lead} doing="답을 준비하고 있어요" />
      ) : null}
      <Troubles ask={ask} busy={busy} onRetry={() => act("retry")} />
      {whole?.status === "done" ? null : plan}
      {!shared ? parts.map((job) => row(job, true)) : null}
      {shared && whole?.status !== "done" && parts.length > 0 ? (
        <div className="card flex flex-col gap-5">
          <h2 className="flex justify-between gap-3 text-sm font-semibold">
            나눠 하는 일
            <span className="text-muted tabular-nums">
              {parts.length}개 중 {done}개 완료
            </span>
          </h2>
          {parts.map((job) => row(job, false))}
        </div>
      ) : null}
      {combining ? <PendingLine ai={combining} doing="결과를 하나로 합치고 있어요" /> : null}
      {whole && !combining ? row(whole, true) : null}
      {whole?.status === "done" ? (
        <div className="ml-12">
          <Fold title={`나눠 한 일 ${parts.length}개`}>
            {plan}
            {parts.map((job) => row(job, false))}
          </Fold>
        </div>
      ) : null}
      {running ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => act("stop")}
          className="btn btn-plain -mt-2 ml-9 self-start"
        >
          중단
        </button>
      ) : null}
    </section>
  );
}
