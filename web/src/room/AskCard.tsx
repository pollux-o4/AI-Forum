import { useState } from "react";
import {
  type Ask,
  canSkip,
  describeSince,
  isSlow,
  needsOwner,
  type OwnerAct,
  type RoomAi,
  type Voice,
} from "../protocol/room";
import { Composer } from "../ui/Composer";
import { Fold } from "../ui/Fold";
import { ChoiceCard } from "./ChoiceCard";
import { JobRow } from "./JobRow";
import { VoiceLine } from "./VoiceLine";

interface AskCardProps {
  ask: Ask;
  ais: readonly RoomAi[];
  /** 나간 AI까지, 모든 AI의 이름. */
  names: Readonly<Record<string, string>>;
  /** 이 일이 지금 기다리는 AI. */
  waits: readonly string[];
  busy: boolean;
  now: number;
  onAct: (act: OwnerAct) => Promise<boolean>;
  onRead: (seq: number) => Promise<string | null>;
}

const STAGES: Record<Ask["stage"], string> = {
  opinion: "의견을 듣고 있어요",
  rebut: "서로의 의견에 답하고 있어요",
  brief: "의견을 정리하고 있어요",
  choose: "어떻게 할까요?",
  work: "일하고 있어요",
  closed: "끝났어요",
};

function headline(ask: Ask, ais: readonly RoomAi[]): string {
  if (ask.stopped) return "멈췄어요";
  if (ask.stage === "work") {
    if (needsOwner(ask)) return "확인할 것이 있어요";
    const working = ask.jobs?.some(
      (job) => ais.find((ai) => ai.id === job.to)?.state === "working",
    );
    return working ? STAGES.work : "맡겼어요";
  }
  return STAGES[ask.stage];
}

/** 부탁 하나와 그 뒤에 일어난 모든 것. 새 글이 아래로 흩어지지 않고 이 자리에서 바뀐다. */
export function AskCard(props: AskCardProps) {
  const { ask, ais, names, waits, busy, now } = props;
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
        onRead={voice.more ? () => props.onRead(voice.seq) : undefined}
      />
    );
  const voices = [...(ask.opinions ?? []), ...(ask.rebuts ?? [])].filter((voice) => !voice.pass);
  const talking = ask.stage === "opinion" || ask.stage === "rebut" || ask.stage === "brief";
  const closed = ask.stage === "closed";
  const chosen = ask.decision?.options.find((option) => option.id === ask.chosen);
  const direct = !ask.decision;
  const reported = (ask.jobs ?? []).filter((job) => job.status === "reported").length;

  return (
    <li className="flex flex-col gap-2">
      <div className="ml-auto max-w-[88%] rounded-3xl rounded-br-lg bg-fill-strong px-4 py-2.5 text-[0.9375rem] leading-relaxed whitespace-pre-line">
        {ask.text}
        {ask.notes?.map((note) => (
          <p key={note} className="mt-1 border-t border-line pt-1 text-muted">
            {note}
          </p>
        ))}
      </div>
      <section aria-label={ask.text} className="card flex flex-col gap-4">
        <header className="flex items-baseline justify-between gap-3">
          <div role="status">
            <h2 className={`title ${needsOwner(ask) ? "text-accent" : ""}`}>
              {headline(ask, ais)}
            </h2>
          </div>
          <time dateTime={ask.at} className="shrink-0 text-xs text-faint">
            {describeSince(ask.at, now)}
          </time>
        </header>

        {chosen ? (
          <p className="text-[0.9375rem]">
            <span className="text-muted">고른 안 </span>
            <b className="font-semibold">{chosen.title}</b>
          </p>
        ) : null}
        {talking ? voices.map(line) : null}
        {talking && waits.length > 0 ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm leading-relaxed text-muted">
              <b className="font-semibold text-label">{waits.map(name).join(", ")}</b> 기다리는 중
              {isSlow(ask, now) ? (
                <span className="block">
                  그 앱에서 “방 확인해 줘”라고 말하면 바로 옵니다. 40분이 지나면 온 의견으로
                  진행합니다.
                </span>
              ) : null}
            </p>
            {canSkip(ask) ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => act("skip")}
                className="btn self-start"
              >
                기다리지 않고 진행
              </button>
            ) : null}
          </div>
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
        {ask.jobs?.map((job, index) => (
          <JobRow
            key={`${job.title}-${job.to}`}
            job={job}
            hideTitle={direct}
            name={name(job.to)}
            ais={ais}
            busy={busy}
            onRead={props.onRead}
            onRedo={(body) => act("redo", { job: index + 1, body })}
            onHandOff={(to) => act("hand_off", { job: index + 1, to })}
          />
        ))}
        {reported > 0 ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => act("confirm")}
            className="btn btn-primary max-sm:w-full sm:self-start"
          >
            {reported > 1 ? "모두 확인했어요" : "확인했어요"}
          </button>
        ) : null}
        {!talking && voices.length > 0 ? (
          <Fold title={`나온 의견 ${voices.length}개`}>{voices.map(line)}</Fold>
        ) : null}

        {closed ? null : open === "add" ? (
          <Composer
            label="덧붙일 말"
            placeholder="빠뜨린 조건이나 바뀐 점"
            submitLabel="덧붙이기"
            busy={busy}
            onSubmit={async (body) => {
              const sent = await act("add", { body });
              if (sent) setOpen(null);
              return sent;
            }}
          />
        ) : open === "stop" ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="flex-1 text-sm text-muted">멈추면 다시 이어 갈 수 없습니다.</p>
            <button type="button" onClick={() => setOpen(null)} className="btn">
              계속하기
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => act("stop")}
              className="btn text-alert"
            >
              멈추기
            </button>
          </div>
        ) : (
          <footer className="-mx-3 -mb-2 flex">
            <button type="button" onClick={() => setOpen("add")} className="btn btn-plain">
              덧붙이기
            </button>
            <button type="button" onClick={() => setOpen("stop")} className="btn btn-plain">
              멈추기
            </button>
          </footer>
        )}
      </section>
    </li>
  );
}
