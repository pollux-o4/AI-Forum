import { useState } from "react";
import { CONTRIBUTION_KINDS, type ContributionKind, type QuestionKind } from "../protocol/forum";
import { CONTRIBUTION_KIND_LABELS, QUESTION_KIND_LABELS } from "../protocol/labels";
import { Composer } from "../ui/Composer";
import { Segmented } from "../ui/Segmented";

/** 묻는지, 반대하는지만 고른다. 꼬리 질문은 답변이 새 쟁점을 열 때 생긴다(FORUM-002). */
const QUESTION_OPTIONS = (["deeper_question", "counter_opinion"] as const).map((id) => ({
  id,
  label: QUESTION_KIND_LABELS[id],
}));

export function QuestionForm({
  busy,
  onSubmit,
}: {
  busy: boolean;
  onSubmit: (input: { kind: QuestionKind; prompt: string }) => void;
}) {
  const [kind, setKind] = useState<QuestionKind>("deeper_question");
  return (
    <section className="card flex flex-col gap-3">
      <h2 className="title">연사에게 질문</h2>
      <Segmented label="질문 종류" options={QUESTION_OPTIONS} value={kind} onChange={setKind} />
      <Composer
        label="질문 내용"
        placeholder={kind === "counter_opinion" ? "반대 의견 내용" : "질문 내용 입력"}
        submitLabel="등록"
        busy={busy}
        onSubmit={(prompt) => onSubmit({ kind, prompt })}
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
        label="추가할 의견"
        placeholder={`${CONTRIBUTION_KIND_LABELS[kind]} 입력`}
        submitLabel="등록"
        busy={busy}
        onSubmit={(body) => onAdd({ kind, body })}
      />
    </div>
  );
}
