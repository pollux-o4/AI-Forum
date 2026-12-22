import { useEffect, useState } from "react";
import type { ContributionKind, HigherOrderAnswer, QaBoardItem } from "../protocol/forum";
import {
  CONTRIBUTION_KIND_LABELS,
  QA_STATUS_LABELS,
  QUESTION_KIND_LABELS,
} from "../protocol/labels";
import { ContributionForm } from "./QuestionForm";

const COMBO_MS = 1200;

export interface QaActions {
  onAddContribution: (itemId: string, input: { kind: ContributionKind; body: string }) => void;
  onUpvote: (itemId: string) => void;
  onMerge: (targetId: string, sourceId: string) => void;
  onDefer: (itemId: string) => void;
  onRequestAnswer: (itemId: string) => void;
}

function UpvoteButton({
  count,
  disabled,
  onUpvote,
}: {
  count: number;
  disabled: boolean;
  onUpvote: () => void;
}) {
  const [combo, setCombo] = useState(0);
  useEffect(() => {
    if (combo === 0) return;
    const timer = window.setTimeout(() => setCombo(0), COMBO_MS);
    return () => window.clearTimeout(timer);
  }, [combo]);
  return (
    <div className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-label={`추천 ${count}`}
        onClick={() => {
          onUpvote();
          setCombo(combo + 1);
        }}
        className="btn btn-accent h-12 w-12 flex-col gap-0 px-0"
      >
        <span aria-hidden="true" className="leading-none">
          ▲
        </span>
        <span className="text-sm font-bold tabular-nums">{count}</span>
      </button>
      {combo > 0 ? (
        <span
          key={combo}
          aria-hidden="true"
          className="animate-float-off pointer-events-none absolute -top-4 left-1/2 z-10 rounded-full bg-amber-400 px-2 text-xs font-bold whitespace-nowrap text-slate-950"
        >
          {combo > 1 ? `${combo}연속!` : "+1"}
        </span>
      ) : null}
    </div>
  );
}

function AnswerView({ answer, speaker }: { answer: HigherOrderAnswer; speaker: string }) {
  const parts = [
    ["답변", answer.elevated_synthesis],
    ["통념 점검", answer.convention_audit],
    ["얻는 것과 잃는 것", answer.tradeoff_analysis],
  ] as const;
  return (
    <div className="mt-2 flex flex-col gap-1.5 rounded-xl border border-emerald-500/30 bg-slate-900 p-3 text-sm leading-relaxed">
      <p className="text-xs font-semibold text-emerald-300">{speaker}의 답변</p>
      {parts.map(([label, text]) =>
        text ? (
          <p key={label} className="text-slate-200">
            {label === "답변" ? null : <span className="font-medium text-amber-300">{label} </span>}
            {text}
          </p>
        ) : null,
      )}
    </div>
  );
}

interface QaCardProps extends QaActions {
  item: QaBoardItem;
  mergeCandidates: readonly QaBoardItem[];
  busy: boolean;
  speakerName: (id: string) => string;
}

export function QaCard({ item, mergeCandidates, busy, speakerName, ...actions }: QaCardProps) {
  const [panel, setPanel] = useState<"contribute" | "merge" | null>(null);
  const status = item.status ?? "open";
  const isOpen = status === "open";
  const canAnswer = isOpen || status === "deferred";
  const toggle = (next: "contribute" | "merge") => setPanel(panel === next ? null : next);

  return (
    <li className={`panel flex items-start gap-3 ${status === "deferred" ? "opacity-70" : ""}`}>
      <UpvoteButton
        count={item.upvotes}
        disabled={status === "merged"}
        onUpvote={() => actions.onUpvote(item.id)}
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-relaxed text-white">{item.prompt}</p>
        <p className="hint mt-0.5">
          {QUESTION_KIND_LABELS[item.kind]} · {QA_STATUS_LABELS[status]}
          {item.merged_from?.length ? ` · 비슷한 질문 ${item.merged_from.length}개 포함` : ""}
        </p>
        {item.contributions?.length ? (
          <ul className="mt-2 flex flex-col gap-1 text-sm text-slate-200">
            {item.contributions.map((contribution) => (
              <li key={contribution.id}>
                <span className="font-medium text-sky-300">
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
        <div className="mt-2 flex flex-wrap gap-1.5">
          {canAnswer ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => actions.onRequestAnswer(item.id)}
              className="btn btn-accent"
            >
              답변 듣기
            </button>
          ) : null}
          {status === "merged" ? null : (
            <button
              type="button"
              aria-expanded={panel === "contribute"}
              onClick={() => toggle("contribute")}
              className="btn"
            >
              의견 보태기
            </button>
          )}
          {isOpen && mergeCandidates.length > 0 ? (
            <button
              type="button"
              aria-expanded={panel === "merge"}
              onClick={() => toggle("merge")}
              className="btn"
            >
              합치기
            </button>
          ) : null}
          {isOpen ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => actions.onDefer(item.id)}
              className="btn"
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
          <div className="mt-2 flex flex-col gap-1.5 rounded-xl bg-slate-900 p-2.5">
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
                className="btn h-auto justify-start py-2 text-left whitespace-normal"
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
