type ForumStage = "keynote" | "presentation" | "panel" | "qa";

export type ControlMode = "auto_mode" | "manual_intervention";

interface StageBlueprintItem {
  stage: ForumStage;
  label: string;
  purpose: string;
}

export const FORUM_STAGES: readonly ForumStage[] = [
  "keynote",
  "presentation",
  "panel",
  "qa",
] as const;

export const DEFAULT_BLUEPRINT: readonly StageBlueprintItem[] = [
  {
    stage: "keynote",
    label: "개회 · 기조연설",
    purpose: "사람 또는 사회자 AI가 논의의 큰 틀(핵심 질문·범위·긴장 축) 설정",
  },
  {
    stage: "presentation",
    label: "발표",
    purpose: "전문가 AI 턴 재사용 · 일방 발표 구간 + 핵심 데이터/쟁점 제시 구간",
  },
  {
    stage: "panel",
    label: "패널 토의",
    purpose: "발표·초청 전문가들이 특정 쟁점에 대해 의견 교환 및 질의응답",
  },
  {
    stage: "qa",
    label: "청중 질의응답",
    purpose: "경험·대안·통념·관념·휴리스틱 덧붙이기 + upvote 고차원 답변(복리 구조)",
  },
] as const;
