import { useState } from "react";
import { CONTRIBUTION_KINDS, type ContributionKind } from "../protocol/forum";
import { CONTRIBUTION_KIND_LABELS } from "../protocol/labels";
import { Composer } from "../ui/Composer";

interface ContributionFormProps {
  busy: boolean;
  onAdd: (input: { kind: ContributionKind; body: string }) => void;
}

/** 질문에 경험이나 대안을 보탠다. 답변할 연사가 함께 읽는다. */
export function ContributionForm({ busy, onAdd }: ContributionFormProps) {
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
