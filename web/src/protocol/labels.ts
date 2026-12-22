// 사용자에게 보이는 의정 용어의 단일 원본.
import type {
  CharacterActionState,
  ContributionKind,
  ForumStage,
  ParticipantRole,
  QaItemStatus,
  QuestionKind,
  SpeechAct,
} from "./forum";

export const STAGE_LABELS: Record<ForumStage, string> = {
  keynote: "개회 · 기조연설",
  presentation: "발표",
  panel: "패널 토의",
  qa: "청중 질의응답",
};

export const SPEECH_ACT_LABELS: Record<SpeechAct, string> = {
  frame: "틀 설정",
  present: "발표",
  claim: "주장",
  rebuttal: "반론",
  evidence: "근거",
  question: "질문",
  synthesis: "종합",
  concession: "부분 수용",
  answer: "답변",
};

export const ROLE_LABELS: Record<ParticipantRole, string> = {
  keynote_speaker: "기조연설자",
  presenter: "발표자",
  guest_panelist: "초청 패널",
  moderator: "사회자",
  audience: "청중",
};

export const ACTION_LABELS: Record<CharacterActionState, string> = {
  speaking: "발언 중",
  listening: "듣는 중",
  noting: "메모 중",
  raising_hand: "발언 요청",
  applauding: "박수 치는 중",
  thinking: "생각 중",
  rebuttal_ready: "반론 준비",
};

export const QUESTION_KIND_LABELS: Record<QuestionKind, string> = {
  counter_opinion: "다른 의견",
  deeper_question: "더 깊은 질문",
  follow_up: "이어지는 질문",
};

export const CONTRIBUTION_KIND_LABELS: Record<ContributionKind, string> = {
  experience: "경험",
  alternative: "대안",
  social_convention: "사회 통념",
  belief: "생각",
  heuristic: "나만의 요령",
};

export const QA_STATUS_LABELS: Record<QaItemStatus, string> = {
  open: "답변 대기",
  answered: "답변 완료",
  deferred: "나중에",
  merged: "합쳐짐",
};

/** "서도현 (1인 창업가)" → "서도현" */
export function shortName(raw: string): string {
  return raw.split(/\s*\(/)[0].trim() || raw;
}
