import { prioritizeQaBoard, type QaBoardItem } from "../protocol/forum";

/** 살아 있는 질문, 미뤄 둔 질문, 다른 질문에 합쳐진 질문 순. 같은 묶음에서는 추천이 많은 순. */
export function buildQaBoardRanking(items: readonly QaBoardItem[]): QaBoardItem[] {
  const group = ({ status }: QaBoardItem) =>
    status === "merged" ? 2 : status === "deferred" ? 1 : 0;
  return prioritizeQaBoard(items).sort((a, b) => group(a) - group(b));
}
