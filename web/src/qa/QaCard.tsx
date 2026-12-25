import { useState } from "react";
import type { ContributionKind, QaBoardItem } from "../protocol/forum";
import {
  CONTRIBUTION_KIND_LABELS,
  QA_STATUS_LABELS,
  QUESTION_KIND_LABELS,
} from "../protocol/labels";
import { AnswerView } from "./AnswerView";
import { ContributionForm } from "./QuestionForm";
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
  mergeCandidates: readonly QaBoardItem[];
  busy: boolean;
  readOnly?: boolean;
  speakerName: (id: string) => string;
}

export function QaCard({
  item,
  mergeCandidates,
  busy,
  readOnly,
  speakerName,
  ...actions
}: QaCardProps) {
  const [panel, setPanel] = useState<"contribute" | "merge" | null>(null);
  const [more, setMore] = useState(false);
  const status = item.status ?? "open";
  const isOpen = status === "open";
  const canAnswer = isOpen || status === "deferred";
  const toggle = (next: "contribute" | "merge") => setPanel(panel === next ? null : next);

  return (
    <li className="card flex items-start gap-4">
      <UpvoteButton
        count={item.upvotes}
        disabled={readOnly || status === "merged"}
        onUpvote={() => actions.onUpvote(item.id)}
      />
      <div className="min-w-0 flex-1">
        <p className="text-base leading-relaxed font-semibold tracking-[-0.01em]">{item.prompt}</p>
        <p className="hint mt-0.5">
          {QUESTION_KIND_LABELS[item.kind]} · {QA_STATUS_LABELS[status]}
          {item.merged_from?.length ? ` · 비슷한 질문 ${item.merged_from.length}개 포함` : ""}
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
        <div hidden={readOnly} className="mt-3 flex flex-wrap gap-1">
          {canAnswer ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => actions.onRequestAnswer(item.id)}
              className="btn btn-tint"
            >
              답변 듣기
            </button>
          ) : null}
          {status === "merged" ? null : (
            <button
              type="button"
              aria-expanded={panel === "contribute"}
              onClick={() => toggle("contribute")}
              className="btn btn-plain"
            >
              의견 보태기
            </button>
          )}
          {isOpen ? (
            <button
              type="button"
              aria-expanded={more}
              onClick={() => setMore(!more)}
              className="btn btn-plain"
            >
              더 보기
            </button>
          ) : null}
          {more && isOpen && mergeCandidates.length > 0 ? (
            <button
              type="button"
              aria-expanded={panel === "merge"}
              onClick={() => toggle("merge")}
              className="btn btn-plain"
            >
              합치기
            </button>
          ) : null}
          {more && isOpen ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => actions.onDefer(item.id)}
              className="btn btn-plain"
            >
              나중에
            </button>
          ) : null}
        </div>
        {panel === "contribute" ? (
          <ContributionForm
            busy={busy}
            onAdd={(input) => {
              actions.onAddContribution(item.id, input);
              setPanel(null);
            }}
          />
        ) : null}
        {panel === "merge" ? (
          <div className="animate-rise mt-3 flex flex-col gap-2 rounded-3xl bg-fill p-4">
            <p className="hint">
              이 질문에 합칠 비슷한 질문을 고르세요. 추천과 의견도 함께 옮겨지며, 다시 나눌 수
              없습니다.
            </p>
            {mergeCandidates.map((candidate) => (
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
