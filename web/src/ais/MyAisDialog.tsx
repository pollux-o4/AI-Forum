import { useEffect, useState } from "react";
import { Dialog } from "../hud/Dialog";
import type { Companion, Connection } from "../protocol/companion";
import { describeVisits } from "../protocol/visits";
import { AiRow } from "./AiRow";
import { AppPicker } from "./AppPicker";
import { ConnectSteps } from "./ConnectSteps";
import { doorOf } from "./connectGuide";
import type { AiDoor } from "./door";

interface MyAisDialogProps {
  ais: readonly Companion[];
  busy: boolean;
  now: number;
  door: AiDoor;
  onConnect: (name: string, app: string) => Promise<Connection | null>;
  onRenew: (id: string) => Promise<Connection | null>;
  onDisconnect: (id: string) => Promise<boolean>;
  /** 연결을 기다리는 동안 목록을 다시 읽는다. */
  onRefresh: () => void;
  onClose: () => void;
}

type Step =
  | { at: "list" | "new" }
  | { at: "ai"; id: string }
  | { at: "made"; made: Connection; before?: string };

const CHECK_MS = 2_000;

/** 한 번 연결해 모든 방에서 부르는 AI. 연결하고, 상태를 보고, 끊는 한 자리다(FORUM-015). */
export function MyAisDialog(props: MyAisDialogProps) {
  const { ais, busy, now, onRefresh, onClose } = props;
  const [step, setStep] = useState<Step>({ at: ais.length > 0 ? "list" : "new" });
  const [leaving, setLeaving] = useState(false);
  const id = step.at === "ai" ? step.id : step.at === "made" ? step.made.ai.id : "";
  const ai = ais.find((item) => item.id === id);
  // 문장을 다시 받았으면, 예전 문장으로 들어온 때가 아니라 그 뒤의 접속을 기다린다.
  const waiting = step.at === "made" && (!ai?.seen_at || ai.seen_at === step.before);
  // 부모가 다시 그릴 때마다 시계를 새로 걸지 않게, 기다리는 동안 하나만 둔다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 기다리기 시작하고 끝날 때만 바뀐다.
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(onRefresh, CHECK_MS);
    return () => window.clearInterval(timer);
  }, [waiting]);
  const move = (next: Step) => {
    setLeaving(false);
    setStep(next);
  };
  const show = (made: Connection | null) => {
    if (made) move({ at: "made", made, before: ai?.seen_at });
  };
  const back = (
    <button type="button" onClick={() => move({ at: "list" })} className="btn max-sm:w-full">
      내 AI 목록
    </button>
  );

  if (step.at === "made") {
    const { made } = step;
    return (
      <Dialog
        title={`${made.ai.name} 연결`}
        onClose={onClose}
        actions={
          waiting ? (
            back
          ) : (
            <button type="button" onClick={onClose} className="btn btn-primary max-sm:w-full">
              완료
            </button>
          )
        }
      >
        <ConnectSteps
          name={made.ai.name}
          address={doorOf(made.ai.app, made.key, props.door)}
          joined={!waiting}
        />
      </Dialog>
    );
  }
  if (step.at === "new") {
    return (
      <Dialog title="새 AI 연결" onClose={onClose} actions={ais.length > 0 ? back : undefined}>
        <AppPicker
          busy={busy}
          connected={ais.map(({ app }) => app)}
          onPick={(name, app) => void props.onConnect(name, app).then(show)}
        />
      </Dialog>
    );
  }
  if (step.at === "ai" && ai) {
    return (
      <Dialog title={ai.name} onClose={onClose} actions={back}>
        <div className="flex flex-col gap-5">
          <p className="text-[0.9375rem] leading-relaxed text-muted">
            {describeVisits(ai, now)}
            {ai.rooms > 0 ? ` · 방 ${ai.rooms}개에 참여 중` : ""}
          </p>
          <div className="flex flex-col items-start gap-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void props.onRenew(ai.id).then(show)}
              className="btn"
            >
              연결 문장 다시 받기
            </button>
            <p className="hint">이전 문장은 바로 만료돼요. 참여한 방과 업무는 그대로예요.</p>
          </div>
          {leaving ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="flex-1 text-sm leading-relaxed text-muted">
                모든 방에서 나가고 담당 업무는 ‘도움 필요’로 바뀌어요. 지난 대화는 유지돼요.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void props
                    .onDisconnect(ai.id)
                    .then((done) => done && move({ at: ais.length > 1 ? "list" : "new" }))
                }
                className="btn btn-danger"
              >
                연결 끊기
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setLeaving(true)}
              className="btn btn-plain -ml-3 self-start text-alert"
            >
              연결 끊기
            </button>
          )}
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog
      title="내 AI"
      onClose={onClose}
      actions={
        <button
          type="button"
          onClick={() => move({ at: "new" })}
          className="btn btn-primary max-sm:w-full"
        >
          새 AI 연결
        </button>
      }
    >
      <ul className="flex flex-col gap-2">
        {ais.map((item) => (
          <AiRow
            key={item.id}
            name={item.name}
            note={describeVisits(item, now)}
            onPick={() => move({ at: "ai", id: item.id })}
          />
        ))}
      </ul>
    </Dialog>
  );
}
