import { useState } from "react";
import {
  CONTRIBUTION_KINDS,
  type ContributionKind,
  type Issue,
  QUESTION_KINDS,
  type QuestionKind,
} from "../protocol/forum";
import { CONTRIBUTION_KIND_LABELS, QUESTION_KIND_LABELS } from "../protocol/labels";
import { Composer } from "../ui/Composer";
import { Segmented } from "../ui/Segmented";
import { Select } from "../ui/Select";

const QUESTION_OPTIONS = QUESTION_KINDS.map((id) => ({ id, label: QUESTION_KIND_LABELS[id] }));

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
  return (
    <section className="card flex flex-col gap-3">
      <h2 className="title">무엇이 궁금하세요?</h2>
      <Segmented label="질문 종류" options={QUESTION_OPTIONS} value={kind} onChange={setKind} />
      {issues.length > 0 ? (
        <Select
          label="관련 쟁점"
          options={[
            { id: "", label: "관련 쟁점 없음" },
            ...issues.map(({ id, title }) => ({ id, label: title })),
          ]}
          value={issueId}
          onChange={setIssueId}
        />
      ) : null}
      <Composer
        label="질문 내용"
        placeholder="궁금한 점이나 다른 생각"
        submitLabel="등록"
        busy={busy}
        onSubmit={(prompt) => onSubmit({ kind, prompt, issueId: issueId || undefined })}
      />
    </section>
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
  return (
    <div className="animate-rise mt-3 flex flex-col gap-3">
      <fieldset className="flex flex-wrap gap-1.5">
        <legend className="sr-only">의견 종류</legend>
        {CONTRIBUTION_KINDS.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={kind === option}
            onClick={() => setKind(option)}
            className={`btn px-3.5 ${kind === option ? "btn-tint" : ""}`}
          >
            {CONTRIBUTION_KIND_LABELS[option]}
          </button>
        ))}
      </fieldset>
      <Composer
        label="보탤 의견"
        placeholder={`${CONTRIBUTION_KIND_LABELS[kind]} 보태기`}
        submitLabel="보태기"
        busy={busy}
        onSubmit={(body) => onAdd({ kind, body })}
      />
    </div>
  );
}
