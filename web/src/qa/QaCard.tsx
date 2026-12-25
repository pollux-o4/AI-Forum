import { useState } from "react";
import type { ContributionKind, QaBoardItem } from "../protocol/forum";
import {
  CONTRIBUTION_KIND_LABELS,
  QA_STATUS_LABELS,
  QUESTION_KIND_LABELS,
} from "../protocol/labels";
import { AnswerView } from "./AnswerView";
import { ContributionForm } from "./ContributionForm";
import { UpvoteButton } from "./UpvoteButton";

export interface QaActions {
  onAddContribution: (itemId: string, input: { kind: ContributionKind; body: string }) => void;
  onUpvote: (itemId: string) => void;
  onMerge: (targetId: string, sourceId: string) => void;
  onDefer: (itemId: string) => void;
  onRequestAnswer: (itemId: string) => void;
}

interface QaCardProps extends QaActions {
  item: QaBoardItem;
  /** 함께 답변을 기다리는 다른 질문. 있을 때만 추천으로 순서를 정하고 통합할 수 있다. */
  rivals: readonly QaBoardItem[];
  answering?: boolean;
  busy: boolean;
  readOnly?: boolean;
  speakerName: (id: string) => string;
}

/** 질문, 상태, 답변. 드물게 쓰는 것은 "더 보기"에 둔다. */
export function QaCard({
  item,
  rivals,
  answering,
  busy,
  readOnly,
  speakerName,
  ...actions
}: QaCardProps) {
  const [panel, setPanel] = useState<"contribute" | "merge" | null>(null);
  const [more, setMore] = useState(false);
  const status = item.status ?? "open";
  const isOpen = status === "open";
  const canAnswer = !answering && (isOpen || status === "deferred");
  const toggle = (next: "contribute" | "merge") => setPanel(panel === next ? null : next);

  return (
    <li className="card flex items-start gap-4">
      {isOpen && rivals.length > 0 ? (
        <UpvoteButton
          count={item.upvotes}
          disabled={readOnly === true}
          onUpvote={() => actions.onUpvote(item.id)}
        />
      ) : null}
      <div className="min-w-0 flex-1">
        <p className="text-base leading-relaxed font-semibold tracking-[-0.01em]">{item.prompt}</p>
        <p className="hint mt-0.5">
          {QUESTION_KIND_LABELS[item.kind]} ·{" "}
          {answering ? (
            <span className="animate-breathe text-accent">답변 준비 중…</span>
          ) : (
            QA_STATUS_LABELS[status]
          )}
          {item.merged_from?.length ? ` · 유사 질문 ${item.merged_from.length}개 포함` : ""}
        </p>
        {item.contributions?.length ? (
          <ul className="mt-3 flex flex-col gap-1.5 text-[0.9375rem] leading-relaxed text-muted">
            {item.contributions.map((contribution) => (
              <li key={contribution.id}>
                <span className="font-medium text-info">
                  {CONTRIBUTION_KIND_LABELS[contribution.kind]}
                </span>{" "}
                {contribution.body}
              </li>
            ))}
          </ul>
        ) : null}
        {item.answer ? (
          <AnswerView answer={item.answer} speaker={speakerName(item.answer.speaker_id)} />
        ) : null}
        {canAnswer && !readOnly ? (
          <div className="mt-3 flex flex-wrap gap-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => actions.onRequestAnswer(item.id)}
              className="btn btn-tint"
            >
              답변 요청
            </button>
            <button
              type="button"
              aria-expanded={more}
              onClick={() => setMore(!more)}
              className="btn btn-plain"
            >
              더 보기
            </button>
            {more ? (
              <>
                <button
                  type="button"
                  aria-expanded={panel === "contribute"}
                  onClick={() => toggle("contribute")}
                  className="btn btn-plain"
                >
                  의견 추가
                </button>
                {isOpen && rivals.length > 0 ? (
                  <button
                    type="button"
                    aria-expanded={panel === "merge"}
                    onClick={() => toggle("merge")}
                    className="btn btn-plain"
                  >
                    통합
                  </button>
                ) : null}
                {isOpen ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => actions.onDefer(item.id)}
                    className="btn btn-plain"
                  >
                    보류
                  </button>
                ) : null}
              </>
            ) : null}
          </div>
        ) : null}
        {panel === "contribute" && canAnswer ? (
          <ContributionForm
            busy={busy}
            onAdd={(input) => {
              actions.onAddContribution(item.id, input);
              setPanel(null);
            }}
          />
        ) : null}
        {panel === "merge" && isOpen && !answering ? (
          <div className="animate-rise mt-3 flex flex-col gap-2 rounded-3xl bg-fill p-4">
            <p className="hint">
              이 질문과 통합할 유사 질문을 선택하세요. 추천과 의견도 함께 이동하며, 다시 분리할 수
              없어요.
            </p>
            {rivals.map((candidate) => (
              <button
                key={candidate.id}
                type="button"
                disabled={busy}
                onClick={() => {
                  actions.onMerge(item.id, candidate.id);
                  setPanel(null);
                }}
                className="choice px-4 py-3 text-[0.9375rem] leading-relaxed"
              >
                {candidate.prompt}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </li>
  );
}
