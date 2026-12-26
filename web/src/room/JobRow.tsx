import { useState } from "react";
import type { AiState, Job, Post, RoomAi } from "../protocol/room";
import { nextVisit } from "../protocol/visits";
import { EvidenceList } from "../ui/EvidenceList";
import { Elapsed } from "./Elapsed";
import { ReadMore } from "./ReadMore";
import { ResultFiles } from "./ResultFiles";
import { CopyButton, ReplyField } from "./replyField";
import { Speaker } from "./Speaker";

const STATUS: Record<Exclude<Job["status"], "assigned">, { label: string; tone: string }> = {
  blocked: { label: "도움 필요", tone: "text-alert" },
  reported: { label: "확인 전", tone: "text-accent" },
  done: { label: "완료", tone: "text-good" },
};
const WAITING: Record<AiState, string> = {
  new: "연결 대기 중",
  resting: "배정 완료",
  called: "응답 대기 중",
  working: "작업 중",
};

/** 언제 시작할지 알면 그때를 말한다. 모르면 상태만 말한다. */
function waitingFor(ai: RoomAi, now: number): string {
  const next = ai.state === "called" ? nextVisit(ai, now) : undefined;
  return next ? `${next} 시작` : WAITING[ai.state];
}

/** 답은 짧은 글이라 목록과 강조 기호만 읽기 좋게 바꾼다. 긴 문서는 파일로 온다. */
const plainText = (text: string) => text.replace(/^\s*[-*] /gm, "• ").replaceAll("**", "");

interface JobRowProps {
  job: Job;
  name: string;
  /** 사용자의 말이 그대로 일이면 제목을 되풀이하지 않는다. */
  hideTitle?: boolean;
  ais: readonly RoomAi[];
  now: number;
  busy: boolean;
  onRead: (seq: number) => Promise<Post | null>;
  /** 보고에 담긴 파일의 저장 주소. */
  fileHref: (seq: number, index: number) => string;
  /** 답을 받지 못한 일을 그대로 다시 맡긴다. */
  onRetry: () => void;
  onRedo: (reason: string) => Promise<boolean>;
  /** 결과를 받아들인다. 다른 결과도 기다리면 그쪽이 더 큰 단추를 가지므로 여기서는 조용하다. */
  onConfirm: () => void;
  alone: boolean;
  onHandOff: (aiId: string) => void;
}

/** 맡은 일 하나: 누가, 무엇을, 어디까지. 사용자가 할 일이 있을 때만 단추가 나온다. */
export function JobRow(props: JobRowProps) {
  const { job, ais, busy } = props;
  const [asking, setAsking] = useState<"redo" | "hand" | null>(null);
  const owner = ais.find((ai) => ai.id === job.to);
  const others = ais.filter((ai) => ai.id !== job.to);
  const status =
    job.status === "assigned"
      ? { label: owner ? waitingFor(owner, props.now) : "배정 완료", tone: "text-muted" }
      : STATUS[job.status];
  /** 답이 왔으면 답이 곧 상태다. */
  const answered = props.hideTitle && job.status === "done";
  const stuck = job.status === "blocked";
  const { report, files } = job;
  const since = job.status === "assigned" ? owner?.since : undefined;
  return (
    <Speaker
      name={props.name}
      aside={
        <span className={`flex shrink-0 gap-2 ${status.tone}`}>
          {answered ? null : status.label}
          {since ? <Elapsed since={since} /> : null}
        </span>
      }
    >
      {props.hideTitle ? null : <p className="font-medium">{job.title}</p>}
      {job.gist ? <p className={`${job.text ? "font-semibold" : ""}`}>{job.gist}</p> : null}
      {job.text ? <p className="whitespace-pre-line">{plainText(job.text)}</p> : null}
      {files?.length && report ? (
        <ResultFiles
          key={`files-${report}`}
          names={files}
          onRead={() => props.onRead(report)}
          hrefOf={(index) => props.fileHref(report, index)}
        />
      ) : null}
      <EvidenceList items={job.evidence} />
      <div className="mt-2 flex flex-wrap gap-2 empty:hidden">
        {answered && job.text ? (
          <CopyButton quiet label="답" value={`${job.gist}\n\n${job.text}`} />
        ) : null}
        {job.status === "reported" || stuck ? (
          <button
            type="button"
            disabled={busy}
            onClick={job.failed ? props.onRetry : () => setAsking("redo")}
            className="btn"
          >
            {job.failed ? "다시 시도" : stuck ? "다시 요청" : "수정 요청"}
          </button>
        ) : null}
        {job.status === "reported" ? (
          <button
            type="button"
            disabled={busy}
            onClick={props.onConfirm}
            className={`btn ${props.alone ? "btn-primary min-w-20" : ""}`}
          >
            완료
          </button>
        ) : null}
        {others.length > 0 && (stuck || (job.status === "assigned" && !owner?.since)) ? (
          <button
            type="button"
            onClick={() => setAsking(asking === "hand" ? null : "hand")}
            className={`btn ${stuck ? "" : "btn-plain -ml-3"}`}
            aria-expanded={asking === "hand"}
          >
            담당 변경
          </button>
        ) : null}
      </div>
      {asking === "redo" ? (
        <ReplyField
          label={stuck ? "다시 요청할 내용" : "수정 요청 내용"}
          placeholder={stuck ? "해결 방법" : "예: 둘째 날은 더 여유롭게 바꿔 줘"}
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
      {/* 할 일이 먼저다. 더 읽을 것은 그 아래에서 기다린다. */}
      {job.more && report ? <ReadMore key={report} onRead={() => props.onRead(report)} /> : null}
    </Speaker>
  );
}
