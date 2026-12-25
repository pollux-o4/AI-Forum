import { useState } from "react";
import type { AiState, Job, RoomAi } from "../protocol/room";
import { Avatar } from "../ui/Avatar";
import { Composer } from "../ui/Composer";
import { ReadMore } from "./ReadMore";

const STATUS: Record<Exclude<Job["status"], "assigned">, { label: string; tone: string }> = {
  blocked: { label: "도움 필요", tone: "text-alert" },
  reported: { label: "확인 요청", tone: "text-accent" },
  done: { label: "완료", tone: "text-good" },
};
const WAITING: Record<AiState, string> = {
  new: "연결 대기 중",
  resting: "배정 완료",
  called: "호출 중",
  working: "작업 중",
};

interface JobRowProps {
  job: Job;
  name: string;
  /** 사용자의 말이 그대로 일이면 제목을 되풀이하지 않는다. */
  hideTitle?: boolean;
  ais: readonly RoomAi[];
  busy: boolean;
  onRead: (seq: number) => Promise<string | null>;
  onRedo: (reason: string) => Promise<boolean>;
  onHandOff: (aiId: string) => void;
}

/** 근거 하나. 주소면 어디로 가는지 보이는 링크로 만든다. */
function Evidence({ text }: { text: string }) {
  if (!/^https?:\/\//.test(text)) return <span className="text-muted">{text}</span>;
  return (
    <a
      href={text}
      target="_blank"
      rel="noreferrer"
      className="text-info underline underline-offset-4"
    >
      {URL.canParse(text) ? new URL(text).hostname : text}
    </a>
  );
}

/** 맡은 일 하나: 누가, 무엇을, 어디까지. 사용자가 할 일이 있을 때만 단추가 나온다. */
export function JobRow(props: JobRowProps) {
  const { job, ais, busy } = props;
  const [asking, setAsking] = useState<"redo" | "hand" | null>(null);
  const owner = ais.find((ai) => ai.id === job.to);
  const others = ais.filter((ai) => ai.id !== job.to);
  const status =
    job.status === "assigned"
      ? { label: owner ? WAITING[owner.state] : "배정 완료", tone: "text-muted" }
      : STATUS[job.status];
  const stuck = job.status === "blocked";
  const { report } = job;
  return (
    <div className="flex gap-3">
      <Avatar name={props.name} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="flex items-baseline justify-between gap-3 text-[0.8125rem] font-semibold">
          <span className="truncate text-muted">{props.name}</span>
          <span className={`shrink-0 ${status.tone}`}>{status.label}</span>
        </p>
        {props.hideTitle ? null : (
          <p className="text-[0.9375rem] leading-relaxed font-medium">{job.title}</p>
        )}
        {job.gist ? <p className="text-[0.9375rem] leading-relaxed">{job.gist}</p> : null}
        {job.more && report ? <ReadMore key={report} onRead={() => props.onRead(report)} /> : null}
        {job.evidence?.length ? (
          <ul aria-label="근거" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {job.evidence.map((item) => (
              <li key={item} className="min-w-0">
                <Evidence text={item} />
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-wrap gap-2 empty:hidden">
          {job.status === "reported" || stuck ? (
            <button type="button" onClick={() => setAsking("redo")} className="btn">
              재요청
            </button>
          ) : null}
          {others.length > 0 && (stuck || job.status === "assigned") ? (
            <button
              type="button"
              onClick={() => setAsking(asking === "hand" ? null : "hand")}
              className={`btn ${stuck ? "" : "btn-plain"}`}
              aria-expanded={asking === "hand"}
            >
              담당 변경
            </button>
          ) : null}
        </div>
        {asking === "redo" ? (
          <Composer
            label="재요청 내용"
            placeholder={stuck ? "해결 방법" : "수정할 내용"}
            submitLabel="보내기"
            busy={busy}
            onSubmit={async (reason) => {
              const sent = await props.onRedo(reason);
              if (sent) setAsking(null);
              return sent;
            }}
          />
        ) : null}
        {asking === "hand" ? (
          <ul aria-label="새 담당 AI" className="flex flex-wrap gap-2">
            {others.map((ai) => (
              <li key={ai.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    props.onHandOff(ai.id);
                    setAsking(null);
                  }}
                  className="btn btn-tint"
                >
                  {ai.name}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
