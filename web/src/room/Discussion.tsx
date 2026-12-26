import { useState } from "react";
import { PointRow } from "../hud/PointRow";
import type { Point } from "../protocol/board";
import {
  type Ask,
  canSkip,
  type OwnerAct,
  type Post,
  type RoomAi,
  type Voice,
} from "../protocol/room";
import { clockTime } from "../protocol/time";
import { describeArrivals } from "../protocol/visits";
import { Fold } from "../ui/Fold";
import { Steps } from "../ui/Steps";
import { ChoiceCard } from "./ChoiceCard";
import { JobRow } from "./JobRow";
import { LateVoices, StillToCome } from "./LateVoices";
import { PendingLine } from "./PendingLine";
import { ReadMore } from "./ReadMore";
import { ReplyField } from "./replyField";
import { Troubles } from "./Troubles";
import { VoiceLine } from "./VoiceLine";

export interface AskProps {
  ask: Ask;
  ais: readonly RoomAi[];
  /** 나간 AI까지, 모든 AI의 이름. */
  names: Readonly<Record<string, string>>;
  /** 이 일이 지금 기다리는 AI. */
  waits: readonly string[];
  /** 그 AI 없이 진행하는 시각. */
  due?: string;
  busy: boolean;
  now: number;
  onAct: (act: OwnerAct) => Promise<boolean>;
  onRead: (seq: number) => Promise<Post | null>;
  fileHref: (seq: number, index: number) => string;
}

/** AI끼리 이야기하는 단계. */
const TALKING: ReadonlySet<Ask["stage"]> = new Set(["opinion", "rebut", "reply", "brief"]);
type Talk = Ask & { stage: keyof typeof STAGES };
/** 화면에 보이는 단계는 셋이다(FORUM-008). 0부터 센다. */
const STEPS = ["의견", "추천안", "업무"].map((title) => ({ id: title, title }));
const STAGES: Record<Exclude<Ask["stage"], "lead">, { step: number; label: string }> = {
  opinion: { step: 0, label: "의견 수렴 중" },
  rebut: { step: 0, label: "의견 조율 중" },
  reply: { step: 0, label: "의견 조율 중" },
  brief: { step: 1, label: "추천안 정리 중" },
  choose: { step: 1, label: "선택 필요" },
  work: { step: 2, label: "작업 중" },
  closed: { step: STEPS.length, label: "완료" },
};

const DOING: Partial<Record<Ask["stage"], string>> = {
  opinion: "의견을 쓰고 있어요",
  rebut: "다른 의견을 검토하고 있어요",
  reply: "지적에 답하고 있어요",
  brief: "추천안을 정리하고 있어요",
};

function headline(ask: Talk, ais: readonly RoomAi[]): string {
  if (ask.stopped) return "중단됨";
  if (ask.stuck) return "답을 받지 못했어요";
  if (ask.stage === "work") {
    if (ask.jobs?.some((job) => job.status === "blocked")) return "도움이 필요해요";
    if (ask.yours) return "결과가 나왔어요";
    const working = ask.jobs?.some(
      (job) => ais.find((ai) => ai.id === job.to)?.state === "working",
    );
    return working ? STAGES.work.label : "시작 대기 중";
  }
  return STAGES[ask.stage].label;
}

/** 고를 일을 함께 의논하는 카드. 새 글이 아래로 흩어지지 않고 이 자리에서 바뀐다. */
export function Discussion(props: AskProps) {
  const { ais, names, waits, due, busy, now } = props;
  const ask = props.ask as Talk;
  const [open, setOpen] = useState<"add" | "stop" | null>(null);
  const name = (id: string) => names[id];
  const act = (kind: OwnerAct["kind"], rest: Partial<OwnerAct> = {}) =>
    props.onAct({ kind, ask: ask.seq, ...rest });
  const line = (voice: Voice) =>
    voice.pass ? null : (
      <VoiceLine
        key={voice.seq}
        name={name(voice.ai)}
        gist={voice.gist}
        evidence={voice.evidence}
        onRead={voice.more ? () => props.onRead(voice.seq) : undefined}
      />
    );
  const said = [...(ask.opinions ?? []), ...(ask.rebuts ?? [])].filter((voice) => !voice.pass);
  const voices = said.filter((voice) => !voice.on && !voice.after);
  const added = said.filter((voice) => voice.after);
  const later = ais.filter((ai) => ask.later?.includes(ai.id));
  const points = ask.points ?? [];
  const contested = points.filter((point) => point.status !== "settled").length;
  const dispute = (point: Point) => {
    const seq = Number(point.id);
    return (
      <div key={point.id} className="border-l-2 border-line pl-4">
        <PointRow point={point} nameOf={name}>
          {said.some((voice) => voice.seq === seq && voice.more) ? (
            <ReadMore onRead={() => props.onRead(seq)} />
          ) : null}
        </PointRow>
      </div>
    );
  };
  const talk = [...voices.map(line), ...points.map(dispute)];
  const talking = TALKING.has(ask.stage);
  const closed = ask.stage === "closed";
  const writing = ais.filter((ai) => ai.state === "working" && waits.includes(ai.id));
  const away = waits.filter((id) => !writing.some((ai) => ai.id === id));
  const chosen = ask.decision?.options.find((option) => option.id === ask.chosen);
  /** 결과가 다 나왔으면 덧붙이거나 멈출 일이 없다. 고칠 것은 업무마다 요청한다. */
  const finished =
    ask.stage === "work" &&
    Boolean(ask.jobs?.every(({ status }) => status === "reported" || status === "done"));
  const reported = (ask.jobs ?? []).filter((job) => job.status === "reported").length;

  return (
    <section aria-label={ask.text} className="card flex flex-col gap-4">
      <header className="flex items-baseline justify-between gap-3">
        <div role="status">
          <h2 className={`title ${ask.yours ? "text-accent" : ""}`}>{headline(ask, ais)}</h2>
        </div>
      </header>
      {ask.stopped ? null : (
        <Steps label="진행 단계" steps={STEPS} current={STAGES[ask.stage].step} />
      )}

      {chosen ? (
        <p className="text-[0.9375rem]">
          <span className="text-muted">선택한 안 </span>
          <b className="font-semibold">{chosen.title}</b>
        </p>
      ) : null}
      {ask.says ? line(ask.says) : null}
      {talking ? talk : null}
      <Troubles ask={ask} busy={busy} onRetry={() => act("retry")} />
      {talking
        ? writing.map((ai) => <PendingLine key={ai.id} ai={ai} doing={DOING[ask.stage]} />)
        : null}
      {talking && away.length > 0 ? (
        <p className="text-sm leading-relaxed text-muted">
          <b className="font-semibold text-label">
            {describeArrivals(
              away.map((id) => ais.find((ai) => ai.id === id) ?? { name: name(id) }),
              now,
            )}
          </b>{" "}
          응답 대기 중{due ? <br /> : null}
          {due ? `${clockTime(due)}까지 답이 없으면 모인 의견으로 진행해요.` : null}
        </p>
      ) : null}
      {talking && waits.length > 0 && canSkip(ask) ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => act("skip")}
          className="btn self-start"
        >
          기다리지 않고 진행
        </button>
      ) : null}

      {ask.stage === "choose" && ask.decision ? (
        <ChoiceCard
          decision={ask.decision}
          plans={ask.plans}
          busy={busy}
          nameOf={name}
          onChoose={(option) => act("choose", { option })}
        />
      ) : null}
      {added.length > 0 ? (
        <LateVoices
          busy={busy}
          onReconsider={ask.stage === "choose" ? () => act("retry") : undefined}
        >
          {added.map(line)}
        </LateVoices>
      ) : null}
      {later.length > 0 && !closed && !finished ? <StillToCome ais={later} now={now} /> : null}
      {ask.jobs?.map((job, index) => (
        <JobRow
          key={`${job.title}-${job.to}`}
          job={job}
          name={name(job.to)}
          ais={ais}
          now={now}
          busy={busy}
          onRead={props.onRead}
          fileHref={props.fileHref}
          alone={reported === 1}
          onConfirm={() => act("confirm", { job: index + 1 })}
          onRetry={() => act("retry", { job: index + 1 })}
          onRedo={(body) => act("redo", { job: index + 1, body })}
          onHandOff={(to) => act("hand_off", { job: index + 1, to })}
        />
      ))}
      {reported > 1 ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => act("confirm")}
          className="btn btn-primary max-sm:w-full sm:self-start"
        >
          모두 완료
        </button>
      ) : null}
      {!talking && talk.length > 0 ? (
        <Fold title={`의견 ${voices.length}개${contested > 0 ? `, 의견 갈림 ${contested}개` : ""}`}>
          {talk}
        </Fold>
      ) : null}

      {closed || finished ? null : open === "add" ? (
        <ReplyField
          label="추가 내용"
          placeholder="추가 조건이나 변경 사항"
          submitLabel="추가"
          busy={busy}
          onSubmit={async (body) => {
            const sent = await act("add", { body });
            if (sent) setOpen(null);
            return sent;
          }}
        />
      ) : open === "stop" ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="flex-1 text-sm text-muted">중단하면 다시 진행할 수 없어요.</p>
          <button type="button" onClick={() => setOpen(null)} className="btn">
            계속하기
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => act("stop")}
            className="btn text-alert"
          >
            중단
          </button>
        </div>
      ) : (
        <footer className="-mx-3 -mb-2 flex">
          <button type="button" onClick={() => setOpen("add")} className="btn btn-plain">
            내용 추가
          </button>
          <button type="button" onClick={() => setOpen("stop")} className="btn btn-plain">
            중단
          </button>
        </footer>
      )}
    </section>
  );
}
