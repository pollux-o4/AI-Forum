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
  keynote: "여는 말",
  presentation: "발표",
  panel: "토론",
  qa: "질문과 답",
};

export const SPEECH_ACT_LABELS: Record<SpeechAct, string> = {
  frame: "여는 말",
  present: "발표",
  claim: "주장",
  rebuttal: "반론",
  evidence: "근거",
  question: "질문",
  synthesis: "정리",
  concession: "일부 인정",
  answer: "답변",
};

export const ROLE_LABELS: Record<ParticipantRole, string> = {
  keynote_speaker: "여는 사람",
  presenter: "발표자",
  guest_panelist: "초대 연사",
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
  deeper_question: "질문",
  follow_up: "이어지는 질문",
};

export const CONTRIBUTION_KIND_LABELS: Record<ContributionKind, string> = {
  experience: "경험",
  alternative: "대안",
  social_convention: "상식",
  belief: "생각",
  heuristic: "나만의 요령",
};

export const QA_STATUS_LABELS: Record<QaItemStatus, string> = {
  open: "답변 대기",
  answered: "답변 완료",
  deferred: "나중에",
  merged: "합쳐짐",
};

/** "서도현 (세 번 옮긴 사람)" → "서도현" */
export function shortName(raw: string): string {
  return raw.split(/\s*\(/)[0].trim() || raw;
}
