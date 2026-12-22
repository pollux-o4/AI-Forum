import { type FormEvent, useEffect, useRef, useState } from "react";
import {
  CONTRIBUTION_KINDS,
  type ContributionKind,
  type HigherOrderAnswer,
  type Issue,
  prioritizeQaBoard,
  type QaBoardItem,
  QUESTION_KINDS,
  type QuestionKind,
} from "../protocol/forum";
import {
  CONTRIBUTION_KIND_LABELS,
  QA_STATUS_LABELS,
  QUESTION_KIND_LABELS,
} from "../protocol/labels";
import { useReorderMotion } from "./useReorderMotion";

const COMBO_MS = 1200;

/** 추천이 많은 순. 미뤄 둔 질문은 추천 수와 관계없이 맨 아래로 간다. */
export function buildQaBoardRanking(items: readonly QaBoardItem[]): QaBoardItem[] {
  const sorted = prioritizeQaBoard(items);
  const isDeferred = (item: QaBoardItem) => item.status === "deferred";
  return [...sorted.filter((item) => !isDeferred(item)), ...sorted.filter(isDeferred)];
}

interface QaActions {
  onAddContribution: (itemId: string, input: { kind: ContributionKind; body: string }) => void;
  onUpvote: (itemId: string) => void;
  onMerge: (targetId: string, sourceId: string) => void;
  onDefer: (itemId: string) => void;
  onRequestAnswer: (itemId: string) => void;
}

interface QaBoardProps extends QaActions {
  items: readonly QaBoardItem[];
  issues: readonly Issue[];
  busy: boolean;
  speakerName: (id: string) => string;
  onSubmitQuestion: (input: { kind: QuestionKind; prompt: string; issueId?: string }) => void;
}

interface KindPickerProps<K extends string> {
  label: string;
  kinds: readonly K[];
  labels: Readonly<Record<K, string>>;
  value: K;
  onChange: (kind: K) => void;
}

function KindPicker<K extends string>({
  label,
  kinds,
  labels,
  value,
  onChange,
}: KindPickerProps<K>) {
  return (
    <fieldset className="flex flex-wrap gap-1.5">
      <legend className="sr-only">{label}</legend>
      {kinds.map((kind) => (
        <button
          key={kind}
          type="button"
          aria-pressed={value === kind}
          onClick={() => onChange(kind)}
          className="btn"
        >
          {labels[kind]}
        </button>
      ))}
    </fieldset>
  );
}

function QuestionForm({
  issues,
  busy,
  onSubmit,
}: {
  issues: readonly Issue[];
  busy: boolean;
  onSubmit: QaBoardProps["onSubmitQuestion"];
}) {
  const [kind, setKind] = useState<QuestionKind>("deeper_question");
  const [issueId, setIssueId] = useState("");
  const [prompt, setPrompt] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!prompt.trim()) return;
    onSubmit({ kind, prompt: prompt.trim(), issueId: issueId || undefined });
    setPrompt("");
  };
  return (
    <form onSubmit={submit} className="panel flex flex-col gap-2">
      <h2 className="panel-title">질문하기</h2>
      <KindPicker
        label="질문 종류"
        kinds={QUESTION_KINDS}
        labels={QUESTION_KIND_LABELS}
        value={kind}
        onChange={setKind}
      />
      {issues.length > 0 ? (
        <select
          value={issueId}
          onChange={(event) => setIssueId(event.target.value)}
          aria-label="관련 쟁점"
          className="field"
        >
          <option value="">관련 쟁점 없음</option>
          {issues.map((issue) => (
            <option key={issue.id} value={issue.id}>
              {issue.title}
            </option>
          ))}
        </select>
      ) : null}
      <div className="flex gap-2">
        <input
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder="궁금한 점이나 다른 생각을 적어 주세요"
          aria-label="질문 내용"
          className="field flex-1"
        />
        <button type="submit" disabled={busy || !prompt.trim()} className="btn btn-primary">
          등록
        </button>
      </div>
    </form>
  );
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

function ContributionForm({
  busy,
  onAdd,
}: {
  busy: boolean;
  onAdd: (input: { kind: ContributionKind; body: string }) => void;
}) {
  const [kind, setKind] = useState<ContributionKind>("experience");
  const [body, setBody] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!body.trim()) return;
    onAdd({ kind, body: body.trim() });
    setBody("");
  };
  return (
    <form onSubmit={submit} className="mt-2 flex flex-col gap-2 rounded-xl bg-slate-900 p-2.5">
      <KindPicker
        label="의견 종류"
        kinds={CONTRIBUTION_KINDS}
        labels={CONTRIBUTION_KIND_LABELS}
        value={kind}
        onChange={setKind}
      />
      <div className="flex gap-2">
        <input
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder={`${CONTRIBUTION_KIND_LABELS[kind]}을 보태 주세요`}
          aria-label="보탤 의견"
          className="field flex-1"
        />
        <button type="submit" disabled={busy || !body.trim()} className="btn btn-primary">
          보태기
        </button>
      </div>
    </form>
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

function QaCard({ item, mergeCandidates, busy, speakerName, ...actions }: QaCardProps) {
  const [panel, setPanel] = useState<"contribute" | "merge" | null>(null);
  const status = item.status ?? "open";
  const isOpen = status === "open";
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
          {isOpen ? (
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
            <p className="hint">이 질문에 합칠 비슷한 질문을 고르세요.</p>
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

export function QaBoard({ items, issues, busy, onSubmitQuestion, ...card }: QaBoardProps) {
  const list = useRef<HTMLUListElement>(null);
  const ranked = buildQaBoardRanking(items);
  const open = ranked.filter((item) => (item.status ?? "open") === "open");
  useReorderMotion(list, ranked.map((item) => item.id).join());

  return (
    <section aria-label="청중 질문" className="flex flex-col gap-2">
      <QuestionForm issues={issues} busy={busy} onSubmit={onSubmitQuestion} />
      {ranked.length === 0 ? (
        <p className="panel hint text-center">아직 질문이 없습니다. 첫 질문을 남겨 보세요.</p>
      ) : null}
      <ul ref={list} className="relative flex flex-col gap-2">
        {ranked.map((item) => (
          <QaCard
            key={item.id}
            item={item}
            mergeCandidates={open.filter((other) => other.id !== item.id)}
            busy={busy}
            {...card}
          />
        ))}
      </ul>
    </section>
  );
}
