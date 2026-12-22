import { useRef } from "react";
import type { Issue, QaBoardItem, QuestionKind } from "../protocol/forum";
import { type QaActions, QaCard } from "./QaCard";
import { QuestionForm } from "./QuestionForm";
import { buildQaBoardRanking } from "./ranking";
import { useReorderMotion } from "./useReorderMotion";

interface QaBoardProps extends QaActions {
  items: readonly QaBoardItem[];
  issues: readonly Issue[];
  busy: boolean;
  /** 남의 포럼을 구경하는 중이라 읽기만 한다. */
  readOnly?: boolean;
  speakerName: (id: string) => string;
  onSubmitQuestion: (input: { kind: QuestionKind; prompt: string; issueId?: string }) => void;
}

export function QaBoard({
  items,
  issues,
  busy,
  readOnly = false,
  onSubmitQuestion,
  ...card
}: QaBoardProps) {
  const list = useRef<HTMLUListElement>(null);
  const ranked = buildQaBoardRanking(items);
  const open = ranked.filter((item) => (item.status ?? "open") === "open");
  useReorderMotion(list, ranked.map((item) => item.id).join());

  return (
    <section aria-label="청중 질문" className="flex flex-col gap-3">
      {readOnly ? null : <QuestionForm issues={issues} busy={busy} onSubmit={onSubmitQuestion} />}
      {ranked.length === 0 ? (
        <p className="card py-10 text-center text-[0.9375rem] text-muted">
          {readOnly ? "아직 질문이 없습니다." : "아직 질문이 없습니다. 첫 질문을 남겨 보세요."}
        </p>
      ) : null}
      <ul ref={list} className="relative flex flex-col gap-3">
        {ranked.map((item) => (
          <QaCard
            key={item.id}
            item={item}
            mergeCandidates={open.filter((other) => other.id !== item.id)}
            busy={busy}
            readOnly={readOnly}
            {...card}
          />
        ))}
      </ul>
    </section>
  );
}
