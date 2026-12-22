import { useState } from "react";
import {
  CONTRIBUTION_KINDS,
  type ContributionKind,
  type Issue,
  QUESTION_KINDS,
  type QuestionKind,
} from "../protocol/forum";
import { CONTRIBUTION_KIND_LABELS, QUESTION_KIND_LABELS } from "../protocol/labels";
import { useDraft } from "../useDraft";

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

export function QuestionForm({
  issues,
  busy,
  onSubmit,
}: {
  issues: readonly Issue[];
  busy: boolean;
  onSubmit: (input: { kind: QuestionKind; prompt: string; issueId?: string }) => void;
}) {
  const [kind, setKind] = useState<QuestionKind>("deeper_question");
  const [issueId, setIssueId] = useState("");
  const draft = useDraft((prompt) => onSubmit({ kind, prompt, issueId: issueId || undefined }));
  return (
    <form onSubmit={draft.submit} className="panel flex flex-col gap-2">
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
          value={draft.value}
          onChange={(event) => draft.setValue(event.target.value)}
          placeholder="궁금한 점이나 다른 생각을 적어 주세요"
          aria-label="질문 내용"
          className="field flex-1"
        />
        <button type="submit" disabled={busy || !draft.trimmed} className="btn btn-primary">
          등록
        </button>
      </div>
    </form>
  );
}

export function ContributionForm({
  busy,
  onAdd,
}: {
  busy: boolean;
  onAdd: (input: { kind: ContributionKind; body: string }) => void;
}) {
  const [kind, setKind] = useState<ContributionKind>("experience");
  const draft = useDraft((body) => onAdd({ kind, body }));
  return (
    <form
      onSubmit={draft.submit}
      className="mt-2 flex flex-col gap-2 rounded-xl bg-slate-900 p-2.5"
    >
      <KindPicker
        label="의견 종류"
        kinds={CONTRIBUTION_KINDS}
        labels={CONTRIBUTION_KIND_LABELS}
        value={kind}
        onChange={setKind}
      />
      <div className="flex gap-2">
        <input
          value={draft.value}
          onChange={(event) => draft.setValue(event.target.value)}
          placeholder={`${CONTRIBUTION_KIND_LABELS[kind]}을 보태 주세요`}
          aria-label="보탤 의견"
          className="field flex-1"
        />
        <button type="submit" disabled={busy || !draft.trimmed} className="btn btn-primary">
          보태기
        </button>
      </div>
    </form>
  );
}
