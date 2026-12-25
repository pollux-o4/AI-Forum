import type { ReactNode } from "react";
import type { ForumProceedings } from "../protocol/forum";
import { DecisionView } from "./DecisionView";
import { Dialog } from "./Dialog";

interface ProceedingsModalProps {
  proceedings: ForumProceedings;
  onClose: () => void;
  onDownloadMarkdown: () => void;
  onStartSpinOff: (seedTopic: string) => void;
}

interface SectionProps<T> {
  title: string;
  items: readonly T[] | undefined;
  empty?: string;
  keyOf: (item: T) => string;
  children: (item: T) => ReactNode;
}

function Section<T>({ title, items = [], empty, keyOf, children }: SectionProps<T>) {
  if (items.length === 0 && !empty) return null;
  return (
    <section className="rounded-3xl bg-fill p-5">
      <h3 className="title">{title}</h3>
      {items.length === 0 ? <p className="hint mt-2">{empty}</p> : null}
      <ul className="mt-2.5 flex flex-col gap-3 text-[0.9375rem] leading-relaxed text-muted">
        {items.map((item) => (
          <li key={keyOf(item)}>{children(item)}</li>
        ))}
      </ul>
    </section>
  );
}

const self = (text: string) => text;

export function ProceedingsModal(props: ProceedingsModalProps) {
  const { proceedings } = props;
  return (
    <Dialog
      title={proceedings.topic}
      eyebrow="토론 결과"
      onClose={props.onClose}
      actions={
        <button type="button" onClick={props.onDownloadMarkdown} className="btn btn-primary">
          파일로 저장
        </button>
      }
    >
      <div className="flex flex-col gap-3">
        {proceedings.decision ? <DecisionView decision={proceedings.decision} /> : null}
        <Section title="함께 따져 본 질문" items={proceedings.frame.core_questions} keyOf={self}>
          {self}
        </Section>
        <Section
          title="합의한 점"
          items={proceedings.agreements}
          keyOf={self}
          empty="합의한 내용이 없습니다."
        >
          {self}
        </Section>
        <Section
          title="더 이야기할 점"
          items={proceedings.open_tradeoffs}
          keyOf={self}
          empty="남은 쟁점이 없습니다."
        >
          {(tradeoff) => (
            <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span>{tradeoff}</span>
              <button
                type="button"
                onClick={() => props.onStartSpinOff(tradeoff)}
                className="btn btn-tint"
              >
                이 주제로 새 포럼
              </button>
            </div>
          )}
        </Section>
        <Section title="주요 쟁점" items={proceedings.issues} keyOf={(issue) => issue.id}>
          {(issue) => (
            <>
              <strong className="font-medium text-label">{issue.title}</strong>
              {issue.description ? <p className="hint">{issue.description}</p> : null}
            </>
          )}
        </Section>
        <Section title="근거" items={proceedings.key_evidence} keyOf={(item) => item.id}>
          {(item) => (
            <>
              {item.summary}
              {item.source_ref ? <span className="hint"> ({item.source_ref})</span> : null}
            </>
          )}
        </Section>
        <Section title="추천을 많이 받은 질문" items={proceedings.top_qa} keyOf={(item) => item.id}>
          {(item) => (
            <>
              <strong className="font-medium text-label">
                {item.prompt} <span className="text-accent">추천 {item.upvotes}</span>
              </strong>
              {item.answer ? <p>{item.answer.elevated_synthesis}</p> : null}
            </>
          )}
        </Section>
      </div>
    </Dialog>
  );
}
