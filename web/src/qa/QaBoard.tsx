import { useRef } from "react";
import type { QaBoardItem } from "../protocol/forum";
import { Composer } from "../ui/Composer";
import { type QaActions, QaCard } from "./QaCard";
import { buildQaBoardRanking } from "./ranking";
import { useReorderMotion } from "./useReorderMotion";

interface QaBoardProps extends QaActions {
  items: readonly QaBoardItem[];
  busy: boolean;
  /** 지금 연사가 답하고 있는 질문. */
  answeringId?: string | null;
  /** 남의 포럼을 구경하는 중이라 읽기만 한다. */
  readOnly?: boolean;
  speakerName: (id: string) => string;
  /** 실패하면 false. 적은 글을 남긴다. */
  onSay: (text: string) => Promise<boolean>;
}

/** 말을 보태는 칸은 하나다. 적으면 연사가 바로 답한다. */
export function QaBoard(props: QaBoardProps) {
  const { items, answeringId, readOnly = false, onSay, ...card } = props;
  const list = useRef<HTMLUListElement>(null);
  const ranked = buildQaBoardRanking(items, answeringId);
  const open = ranked.filter((item) => (item.status ?? "open") === "open");
  useReorderMotion(list, ranked.map((item) => item.id).join());

  return (
    <section aria-label="질문과 의견" className="flex flex-col gap-3">
      {readOnly ? null : (
        <section className="card flex flex-col gap-3">
          <div>
            <h2 className="title">질문이나 의견 보내기</h2>
            <p className="hint mt-1">보내면 연사가 바로 답변해요.</p>
          </div>
          <Composer
            label="질문이나 의견"
            placeholder="궁금한 점이나 다른 의견"
            submitLabel="보내기"
            busy={card.busy}
            onSubmit={onSay}
          />
        </section>
      )}
      {readOnly && ranked.length === 0 ? (
        <p className="card py-10 text-center text-[0.9375rem] text-muted">아직 질문이 없어요.</p>
      ) : null}
      <ul ref={list} className="relative flex flex-col gap-3 empty:hidden">
        {ranked.map((item) => (
          <QaCard
            key={item.id}
            item={item}
            answering={item.id === answeringId}
            rivals={open.filter((other) => other.id !== item.id)}
            readOnly={readOnly}
            {...card}
          />
        ))}
      </ul>
    </section>
  );
}
