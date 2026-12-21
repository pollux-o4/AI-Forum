import type { ForumProceedings } from "../protocol/forum";

interface ProceedingsModalProps {
  open: boolean;
  proceedings: ForumProceedings | null;
  onClose: () => void;
  onDownloadMarkdown: () => void;
  onStartSpinOff: (seedTopic: string) => void;
}

export function ProceedingsModal({
  open,
  proceedings,
  onClose,
  onDownloadMarkdown,
  onStartSpinOff,
}: ProceedingsModalProps) {
  if (!open || !proceedings) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="포럼 회의록"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
    >
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-950 p-5 text-slate-100 shadow-2xl">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <div className="text-[11px] font-medium text-amber-300">공식 회의록 · Proceedings</div>
            <h2 className="mt-0.5 text-lg font-semibold text-white">{proceedings.topic}</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onDownloadMarkdown}
              className="cursor-pointer rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-300"
            >
              Markdown 다운로드
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="cursor-pointer rounded-lg border border-slate-800 px-2.5 py-1 text-xs text-slate-400 hover:border-slate-600 hover:text-white"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="mt-4 space-y-4 text-xs">
          <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
            <h3 className="font-semibold text-amber-300">핵심 질문 (Discussion Frame)</h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-200">
              {proceedings.frame.core_questions.map((question) => (
                <li key={question}>{question}</li>
              ))}
            </ul>
          </section>

          {proceedings.key_evidence && proceedings.key_evidence.length > 0 ? (
            <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <h3 className="font-semibold text-amber-300">핵심 근거</h3>
              <ul className="mt-1.5 space-y-1.5 text-slate-200">
                {proceedings.key_evidence.map((ev) => (
                  <li key={ev.id} className="rounded-lg bg-slate-950/70 px-2.5 py-1.5">
                    <span>{ev.summary}</span>
                    {ev.source_ref ? (
                      <span className="ml-2 text-[10px] text-slate-500">({ev.source_ref})</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {proceedings.issues && proceedings.issues.length > 0 ? (
            <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <h3 className="font-semibold text-amber-300">주요 쟁점</h3>
              <ul className="mt-1.5 space-y-1.5 text-slate-200">
                {proceedings.issues.map((issue) => (
                  <li key={issue.id} className="rounded-lg bg-slate-950/70 px-2.5 py-1.5">
                    <div className="font-medium text-white">{issue.title}</div>
                    {issue.description ? (
                      <p className="mt-0.5 text-slate-400">{issue.description}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <div className="grid gap-3 md:grid-cols-2">
            <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <h3 className="font-semibold text-emerald-300">합의된 사항</h3>
              {proceedings.agreements && proceedings.agreements.length > 0 ? (
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-200">
                  {proceedings.agreements.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 text-slate-500">기록된 합의 사항이 없습니다.</p>
              )}
            </section>

            <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <h3 className="font-semibold text-rose-300">미해결 트레이드오프</h3>
              {proceedings.open_tradeoffs && proceedings.open_tradeoffs.length > 0 ? (
                <ul className="mt-1.5 space-y-2 text-slate-200">
                  {proceedings.open_tradeoffs.map((tradeoff) => (
                    <li
                      key={tradeoff}
                      className="flex flex-col gap-1.5 rounded-lg bg-slate-950/70 p-2"
                    >
                      <span>{tradeoff}</span>
                      <button
                        type="button"
                        onClick={() => onStartSpinOff(tradeoff)}
                        className="self-start cursor-pointer rounded-lg border border-amber-400/50 bg-amber-400/10 px-2.5 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-400/20"
                      >
                        후속 포럼(Spin-off) 개시 →
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 text-slate-500">미해결 쟁점이 없습니다.</p>
              )}
            </section>
          </div>

          {proceedings.top_qa && proceedings.top_qa.length > 0 ? (
            <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <h3 className="font-semibold text-amber-300">상위 Q&A 고차원 답변</h3>
              <div className="mt-2 space-y-2">
                {proceedings.top_qa.map((item) => (
                  <article key={item.id} className="rounded-lg bg-slate-950/70 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-white">{item.prompt}</span>
                      <span className="shrink-0 font-mono text-[11px] text-amber-300">
                        ▲ {item.upvotes}
                      </span>
                    </div>
                    {item.answer ? (
                      <p className="mt-1.5 leading-relaxed text-slate-300">
                        {item.answer.elevated_synthesis}
                      </p>
                    ) : null}
                  </article>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
