import { prioritizeQaBoard, type QaBoardItem } from "../protocol/forum";

const GROUPS = { answered: 1, open: 2, deferred: 3, merged: 4 } as const;

/** 방금 답한 말이 맨 위, 그다음 기다리는 질문(추천이 많은 순), 보류, 통합. 답하는 중인 질문은 늘 처음이다. */
export function buildQaBoardRanking(
  items: readonly QaBoardItem[],
  answeringId?: string | null,
): QaBoardItem[] {
  const group = ({ id, status = "open" }: QaBoardItem) => (id === answeringId ? 0 : GROUPS[status]);
  const answeredAt = ({ answer }: QaBoardItem) => answer?.answered_at ?? "";
  return prioritizeQaBoard(items).sort(
    (a, b) => group(a) - group(b) || answeredAt(b).localeCompare(answeredAt(a)),
  );
}
