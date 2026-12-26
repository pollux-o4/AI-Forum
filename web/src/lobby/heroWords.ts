// 첫 화면의 말. 누가 답하는지에 따라 할 수 있는 일이 달라, 묻는 말도 다르다.
import { TOPIC_LIMIT } from "../protocol/newForum";
import type { HeroWords } from "./AskHero";

export const FORUM_WORDS: HeroWords = {
  title: "어떤 결정이 필요하세요?",
  lead: "관점이 다른 AI가 토론하고 추천안을 정리해요.",
  label: "결정할 주제",
  placeholder: "예: 전세로 살까, 집을 살까?",
  limit: TOPIC_LIMIT,
};

export const PC_WORDS: HeroWords = {
  title: "무엇을 도와드릴까요?",
  lead: "두 AI가 의논해 추천하고, 고르면 결과물까지 만들어요.",
  label: "요청 내용",
  placeholder: "예: 부모님과 갈 1박 2일 여행을 계획해 줘",
  limit: 1000,
};

export const PC_STARTERS = [
  {
    id: "trip",
    title: "주말 여행 계획",
    topic:
      "이번 주말에 서울에서 2시간 안에 다녀올 1박 2일 여행을 계획해 줘. 예산은 둘이서 40만 원이야.",
  },
  {
    id: "laptop",
    title: "노트북 고르기",
    topic: "문서 작업과 영상 시청에 쓸 노트북을 150만 원 안에서 골라 비교표로 정리해 줘.",
  },
  {
    id: "exercise",
    title: "4주 운동 계획",
    topic: "일주일에 세 번, 집에서 30분씩 할 수 있는 4주 운동 계획표를 만들어 줘.",
  },
];
