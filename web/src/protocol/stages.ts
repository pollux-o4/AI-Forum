// 토론 순서의 이름. 토론 화면 밖의 목록에서도 쓴다.
import type { ForumStage } from "./forum";

export const STAGE_LABELS: Record<ForumStage, string> = {
  keynote: "개회",
  presentation: "발표",
  panel: "토론",
  qa: "질의응답",
};

/** 아직 보지 못한 사람에게 이 순서에 무슨 일이 있는지. */
export const STAGE_GUIDES: Record<ForumStage, string> = {
  keynote: "사회자가 무엇을 결정할지 정리해요.",
  presentation: "연사가 차례로 의견과 근거를 말해요.",
  panel: "서로 반론하며 의견을 좁혀요.",
  qa: "청중의 질문에 답하고 추천안을 정리해요.",
};
