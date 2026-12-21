import { AnimatePresence, motion } from "motion/react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import {
  CONTRIBUTION_KINDS,
  type ContributionKind,
  type Issue,
  prioritizeQaBoard,
  type QaBoardItem,
  type QaItemStatus,
  QUESTION_KINDS,
  type QuestionKind,
} from "../protocol/forum";

export const QUESTION_KIND_LABELS: Record<QuestionKind, string> = {
  counter_opinion: "다른 의견",
  deeper_question: "더 나아간 질문",
  follow_up: "꼬리 질문",
};

export const CONTRIBUTION_KIND_LABELS: Record<ContributionKind, string> = {
  experience: "경험",
  alternative: "대안",
  social_convention: "사회 통념",
  belief: "관념",
  heuristic: "휴리스틱",
};

const CONTRIBUTION_BADGE_CLASSES: Record<ContributionKind, string> = {
  experience: "border-emerald-500/40 bg-emerald-500/15 text-emerald-200",
  alternative: "border-sky-500/40 bg-sky-500/15 text-sky-200",
  social_convention: "border-amber-500/40 bg-amber-500/15 text-amber-200",
  belief: "border-violet-500/40 bg-violet-500/15 text-violet-200",
  heuristic: "border-rose-500/40 bg-rose-500/15 text-rose-200",
};

const STATUS_LABELS: Record<QaItemStatus, string> = {
  open: "대기",
  answered: "답변 완료",
  deferred: "보류",
  merged: "병합됨",
};

const STATUS_BADGE_CLASSES: Record<QaItemStatus, string> = {
  open: "border-slate-700 bg-slate-800/80 text-slate-300",
  answered: "border-emerald-500/40 bg-emerald-500/15 text-emerald-200",
  deferred: "border-slate-700/70 bg-slate-900 text-slate-500",
  merged: "border-amber-500/30 bg-amber-500/10 text-amber-300",
};

export function formatQaContributionCount(item: QaBoardItem): string {
  const count = item.contributions?.length ?? 0;
  return count === 0 ? "기여 없음" : `기여 ${count}건`;
}

export function buildQaBoardRanking(items: readonly QaBoardItem[]): QaBoardItem[] {
  const sorted = prioritizeQaBoard(items);
  const active: QaBoardItem[] = [];
  const deferred: QaBoardItem[] = [];
  for (const item of sorted) {
    if (item.status === "deferred") {
      deferred.push(item);
    } else {
      active.push(item);
    }
  }
  return [...active, ...deferred];
}

interface QaBoardProps {
  items: QaBoardItem[];
  issues?: Issue[];
  busy?: boolean;
  onSubmitQuestion?: (input: { kind: QuestionKind; prompt: string; issueId?: string }) => void;
  onAddContribution?: (itemId: string, input: { kind: ContributionKind; body: string }) => void;
  onUpvote?: (itemId: string) => void;
  onMerge?: (targetId: string, sourceId: string) => void;
  onDefer?: (itemId: string) => void;
  onRequestAnswer?: (itemId: string) => void;
}

interface ComboState {
  itemId: string;
  count: number;
  nonce: number;
}

export function QaBoard({
  items,
  issues = [],
  busy = false,
  onSubmitQuestion,
  onAddContribution,
  onUpvote,
  onMerge,
  onDefer,
  onRequestAnswer,
}: QaBoardProps) {
  const [questionKind, setQuestionKind] = useState<QuestionKind>("deeper_question");
  const [selectedIssueId, setSelectedIssueId] = useState<string>("");
  const [prompt, setPrompt] = useState("");
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [contributionKind, setContributionKind] = useState<ContributionKind>("experience");
  const [contributionBody, setContributionBody] = useState("");
  const [combo, setCombo] = useState<ComboState | null>(null);
  const comboTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (comboTimerRef.current !== null) {
        window.clearTimeout(comboTimerRef.current);
      }
    };
  }, []);

  const rankedItems = buildQaBoardRanking(items);
  const openItems = rankedItems.filter((item) => (item.status ?? "open") === "open");

  const handleSubmitQuestion = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || !onSubmitQuestion) return;
    onSubmitQuestion({
      kind: questionKind,
      prompt: trimmed,
      issueId: selectedIssueId || undefined,
    });
    setPrompt("");
  };

  const handleAddContribution = (event: FormEvent, itemId: string) => {
    event.preventDefault();
    const trimmed = contributionBody.trim();
    if (!trimmed || !onAddContribution) return;
    onAddContribution(itemId, {
      kind: contributionKind,
      body: trimmed,
    });
    setContributionBody("");
  };

  const handleUpvote = (itemId: string) => {
    if (!onUpvote) return;
    onUpvote(itemId);
    setCombo((prev) => {
      const nextCount = prev && prev.itemId === itemId ? prev.count + 1 : 1;
      return {
        itemId,
        count: nextCount,
        nonce: (prev?.nonce ?? 0) + 1,
      };
    });
    if (comboTimerRef.current !== null) {
      window.clearTimeout(comboTimerRef.current);
    }
    comboTimerRef.current = window.setTimeout(() => {
      setCombo(null);
    }, 1200);
  };

  return (
    <section
      className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900/80 p-3 text-slate-100 shadow-lg"
      aria-label="청중 Q&A 보드"
    >
      <header className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
        <div>
          <h2 className="text-sm font-semibold text-amber-400">복리 청중 Q&amp;A 보드</h2>
          <p className="text-[11px] text-slate-400">
            5종 기여 덧붙이기 + Upvote 실시간 우선순위 정렬
          </p>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300">
          {openItems.length}건 대기 / 총 {items.length}건
        </span>
      </header>

      <form
        onSubmit={handleSubmitQuestion}
        className="flex flex-col gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {QUESTION_KINDS.map((kind) => {
            const active = questionKind === kind;
            return (
              <button
                key={kind}
                type="button"
                onClick={() => setQuestionKind(kind)}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                  active
                    ? "border-amber-400/70 bg-amber-400/20 text-amber-200"
                    : "border-slate-700 bg-slate-800/70 text-slate-400 hover:border-slate-600 hover:text-slate-200"
                }`}
              >
                {QUESTION_KIND_LABELS[kind]}
              </button>
            );
          })}

          {issues.length > 0 && (
            <select
              value={selectedIssueId}
              onChange={(event) => setSelectedIssueId(event.target.value)}
              aria-label="연결 쟁점 선택"
              className="ml-auto rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 focus:border-amber-400 focus:outline-none"
            >
              <option value="">쟁점 미지정</option>
              {issues.map((issue) => (
                <option key={issue.id} value={issue.id}>
                  {issue.title}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex gap-1.5">
          <input
            type="text"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="질문 또는 다른 의견을 입력하세요..."
            disabled={busy}
            className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={busy || !prompt.trim()}
            className="shrink-0 rounded-md bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
          >
            등록
          </button>
        </div>
      </form>

      {rankedItems.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-800 bg-slate-950/40 p-4 text-center text-xs text-slate-500">
          아직 등록된 질문이 없습니다. 첫 질문으로 논의를 확장해 보세요.
        </div>
      ) : (
        <motion.ul className="flex flex-col gap-2" layout>
          {rankedItems.map((item) => {
            const status: QaItemStatus = item.status ?? "open";
            const contributions = item.contributions ?? [];
            const isExpanded = expandedItemId === item.id;
            const mergeCandidates = openItems.filter((candidate) => candidate.id !== item.id);
            const showCombo = combo?.itemId === item.id;

            return (
              <motion.li
                key={item.id}
                layout
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className={`rounded-lg border p-2.5 transition-colors ${
                  status === "deferred"
                    ? "border-slate-800/70 bg-slate-950/40 opacity-70"
                    : "border-slate-800 bg-slate-800/50 hover:border-slate-700"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <div className="relative flex shrink-0 flex-col items-center">
                    <button
                      type="button"
                      onClick={() => handleUpvote(item.id)}
                      disabled={busy || status === "merged"}
                      className="flex min-w-[46px] flex-col items-center rounded-md border border-amber-400/40 bg-slate-900 px-2 py-1 text-amber-300 transition hover:border-amber-400 hover:bg-amber-400/15 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                      aria-label={`추천 ${item.upvotes}표`}
                    >
                      <span className="text-[10px] leading-none">▲</span>
                      <span className="mt-0.5 text-xs font-bold tabular-nums">{item.upvotes}</span>
                    </button>

                    <AnimatePresence>
                      {showCombo && combo && (
                        <motion.span
                          key={combo.nonce}
                          initial={{ opacity: 0, y: 6, scale: 0.85 }}
                          animate={{ opacity: 1, y: -6, scale: 1 }}
                          exit={{ opacity: 0, y: -14, scale: 0.9 }}
                          transition={{ duration: 0.2 }}
                          className="pointer-events-none absolute -top-5 whitespace-nowrap rounded-full border border-amber-400/60 bg-slate-950 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 shadow"
                        >
                          {combo.count >= 2 ? `🔥 ${combo.count} 콤보` : "+1"}
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                        {QUESTION_KIND_LABELS[item.kind]}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${STATUS_BADGE_CLASSES[status]}`}
                      >
                        {STATUS_LABELS[status]}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {formatQaContributionCount(item)}
                      </span>
                      {item.merged_from && item.merged_from.length > 0 && (
                        <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-200">
                          병합 {item.merged_from.length}건
                        </span>
                      )}
                    </div>

                    <p className="mt-1.5 text-xs leading-relaxed text-slate-100">{item.prompt}</p>

                    {contributions.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {contributions.map((contribution) => (
                          <span
                            key={contribution.id}
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] ${CONTRIBUTION_BADGE_CLASSES[contribution.kind]}`}
                          >
                            <span className="font-semibold">
                              {CONTRIBUTION_KIND_LABELS[contribution.kind]}
                            </span>
                            <span className="text-slate-100/90">{contribution.body}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setExpandedItemId(isExpanded ? null : item.id)}
                        className="rounded border border-slate-700 bg-slate-900/80 px-2 py-0.5 text-[10px] text-slate-300 transition hover:border-slate-500 hover:text-white"
                      >
                        {isExpanded ? "기여 닫기" : "+ 기여 덧붙이기"}
                      </button>

                      {status === "open" && onRequestAnswer && (
                        <button
                          type="button"
                          onClick={() => onRequestAnswer(item.id)}
                          disabled={busy}
                          className="rounded border border-amber-400/50 bg-amber-400/15 px-2 py-0.5 text-[10px] font-medium text-amber-200 transition hover:bg-amber-400/25 disabled:opacity-40"
                        >
                          고차원 답변 요청
                        </button>
                      )}

                      {status === "open" && onDefer && (
                        <button
                          type="button"
                          onClick={() => onDefer(item.id)}
                          disabled={busy}
                          className="rounded border border-slate-700 bg-slate-900/60 px-2 py-0.5 text-[10px] text-slate-400 transition hover:text-slate-200 disabled:opacity-40"
                        >
                          보류
                        </button>
                      )}

                      {status === "open" && mergeCandidates.length > 0 && onMerge && (
                        <button
                          type="button"
                          onClick={() => onMerge(item.id, mergeCandidates[0].id)}
                          disabled={busy}
                          className="rounded border border-slate-700 bg-slate-900/60 px-2 py-0.5 text-[10px] text-slate-300 transition hover:border-amber-400/40 hover:text-amber-200 disabled:opacity-40"
                        >
                          중복 병합
                        </button>
                      )}
                    </div>

                    {isExpanded && (
                      <form
                        onSubmit={(event) => handleAddContribution(event, item.id)}
                        className="mt-2 flex flex-col gap-1.5 rounded-md border border-slate-800 bg-slate-950/70 p-2"
                      >
                        <div className="flex flex-wrap gap-1">
                          {CONTRIBUTION_KINDS.map((kind) => {
                            const active = contributionKind === kind;
                            return (
                              <button
                                key={kind}
                                type="button"
                                onClick={() => setContributionKind(kind)}
                                className={`rounded-full border px-2 py-0.5 text-[10px] transition ${
                                  active
                                    ? CONTRIBUTION_BADGE_CLASSES[kind]
                                    : "border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200"
                                }`}
                              >
                                {CONTRIBUTION_KIND_LABELS[kind]}
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={contributionBody}
                            onChange={(event) => setContributionBody(event.target.value)}
                            placeholder={`${CONTRIBUTION_KIND_LABELS[contributionKind]} 내용을 덧붙이세요...`}
                            disabled={busy}
                            className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={busy || !contributionBody.trim()}
                            className="rounded bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-950 transition hover:bg-white disabled:opacity-40"
                          >
                            추가
                          </button>
                        </div>
                      </form>
                    )}

                    {item.answer && (
                      <div className="mt-2.5 space-y-1.5 rounded-md border border-emerald-500/30 bg-slate-950/80 p-2.5">
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-300">
                          고차원 답변 ({item.answer.speaker_id})
                        </div>
                        {item.answer.convention_audit && (
                          <div className="text-[11px] leading-relaxed text-slate-300">
                            <span className="font-semibold text-amber-300">
                              통념/휴리스틱 검증:{" "}
                            </span>
                            {item.answer.convention_audit}
                          </div>
                        )}
                        {item.answer.tradeoff_analysis && (
                          <div className="text-[11px] leading-relaxed text-slate-300">
                            <span className="font-semibold text-sky-300">트레이드오프 분석: </span>
                            {item.answer.tradeoff_analysis}
                          </div>
                        )}
                        <div className="text-[11px] leading-relaxed text-slate-100">
                          <span className="font-semibold text-emerald-300">고차원 종합 해법: </span>
                          {item.answer.elevated_synthesis}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </motion.li>
            );
          })}
        </motion.ul>
      )}
    </section>
  );
}
