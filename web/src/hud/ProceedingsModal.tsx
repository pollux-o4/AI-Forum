import { type ReactNode, useState } from "react";
import type { FollowUp, ForumProceedings } from "../protocol/forum";
import { Fold } from "../ui/Fold";
import { DecisionView } from "./DecisionView";
import { Dialog } from "./Dialog";
import { PointRow } from "./PointRow";

interface ProceedingsModalProps {
  proceedings: ForumProceedings;
  onClose: () => void;
  onDownloadMarkdown: () => void;
  speakerName: (id: string) => string;
  /** 남이 연 포럼의 결과를 볼 때는 넘기지 않는다. */
  onFollowUp?: (next: FollowUp) => void;
}

interface SectionProps<T> {
  title: string;
  items: readonly T[] | undefined;
  empty?: string;
  /** 이미 묶음 안에 있다. */
  plain?: boolean;
  keyOf: (item: T) => string;
  children: (item: T) => ReactNode;
}

function Section<T>({ title, items = [], empty, plain, keyOf, children }: SectionProps<T>) {
  if (items.length === 0 && !empty) return null;
  return (
    <section className={plain ? "" : "rounded-3xl bg-fill p-5"}>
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
  const { proceedings, onFollowUp } = props;
  const { points = [] } = proceedings;
  const settled = points.filter((point) => point.status === "settled");
  const [outcome, setOutcome] = useState("");
  const followUp = (topic?: string) =>
    onFollowUp?.({ topic, outcome: outcome.trim() || undefined });
  return (
    <Dialog
      title={proceedings.topic}
      eyebrow="토론 결과"
      onClose={props.onClose}
      actions={
        <button type="button" onClick={props.onDownloadMarkdown} className="btn">
          파일로 저장
        </button>
      }
    >
      <div className="flex flex-col gap-3">
        {proceedings.decision ? <DecisionView decision={proceedings.decision} /> : null}
        <Section
          title="정리된 쟁점"
          items={settled}
          keyOf={(point) => point.id}
          empty="정리된 쟁점이 없어요."
        >
          {(point) => <PointRow point={point} nameOf={props.speakerName} hideStatus />}
        </Section>
        <Section
          title="남은 쟁점"
          items={points.filter((point) => !settled.includes(point))}
          keyOf={(point) => point.id}
          empty="남은 쟁점이 없어요."
        >
          {(point) => (
            <PointRow point={point} nameOf={props.speakerName} hideStatus>
              {onFollowUp ? (
                <button
                  type="button"
                  onClick={() => followUp(point.title)}
                  className="btn btn-plain -ml-3 self-start"
                >
                  이 쟁점으로 토론<span className="sr-only">: {point.title}</span>
                </button>
              ) : null}
            </PointRow>
          )}
        </Section>
        <Fold card title="토론 내용 더 보기">
          <Section plain title="핵심 질문" items={proceedings.frame.core_questions} keyOf={self}>
            {self}
          </Section>
          <Section plain title="근거" items={proceedings.key_evidence} keyOf={(item) => item.id}>
            {(item) => (
              <>
                {item.summary}
                {item.source_ref ? <span className="hint"> ({item.source_ref})</span> : null}
              </>
            )}
          </Section>
          <Section
            plain
            title="추천이 많은 질문"
            items={proceedings.top_qa}
            keyOf={(item) => item.id}
          >
            {(item) => (
              <>
                <strong className="font-medium text-label">
                  {item.prompt} <span className="text-accent">추천 {item.upvotes}</span>
                </strong>
                {item.answer ? <p>{item.answer.elevated_synthesis}</p> : null}
              </>
            )}
          </Section>
        </Fold>
        {onFollowUp ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              followUp();
            }}
            className="flex flex-col gap-3 rounded-3xl bg-fill p-5"
          >
            <div>
              <h3 className="title">이어서 논의</h3>
              <p id="follow-up-hint" className="hint mt-1">
                지금까지 정리한 내용을 이어받아 새 포럼을 열어요.
              </p>
            </div>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              실제로 해 본 결과 (선택)
              <input
                value={outcome}
                onChange={(event) => setOutcome(event.target.value)}
                placeholder="예: 비용이 예상보다 많이 들었어요"
                maxLength={300}
                aria-describedby="follow-up-hint"
                className="field"
              />
            </label>
            <button type="submit" className="btn btn-tint self-start">
              이어서 토론하기
            </button>
          </form>
        ) : null}
      </div>
    </Dialog>
  );
}
