// 사용자에게 보이는 의정 용어의 단일 원본.
import type { Point } from "./board";
import type {
  CharacterActionState,
  ContributionKind,
  ForumStage,
  Participant,
  ParticipantRole,
  QaItemStatus,
  QuestionKind,
  SpeechAct,
} from "./forum";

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

export const SPEECH_ACT_LABELS: Record<SpeechAct, string> = {
  frame: "개회",
  present: "발표",
  claim: "주장",
  rebuttal: "반론",
  evidence: "근거",
  question: "질문",
  synthesis: "정리",
  concession: "부분 동의",
  answer: "답변",
};

export const ROLE_LABELS: Record<ParticipantRole, string> = {
  keynote_speaker: "기조 연사",
  presenter: "발표자",
  guest_panelist: "초대 연사",
  moderator: "사회자",
  audience: "청중",
};

export const ACTION_LABELS: Record<CharacterActionState, string> = {
  speaking: "발언 중",
  listening: "경청 중",
  noting: "메모 중",
  raising_hand: "발언 요청",
  applauding: "박수 중",
  thinking: "생각 중",
  rebuttal_ready: "반론 준비",
};

export const QUESTION_KIND_LABELS: Record<QuestionKind, string> = {
  counter_opinion: "반대 의견",
  deeper_question: "질문",
  follow_up: "추가 질문",
};

export const CONTRIBUTION_KIND_LABELS: Record<ContributionKind, string> = {
  experience: "경험",
  alternative: "대안",
  social_convention: "상식",
  belief: "생각",
  heuristic: "노하우",
};

export const QA_STATUS_LABELS: Record<QaItemStatus, string> = {
  open: "답변 대기",
  answered: "답변 완료",
  deferred: "보류",
  merged: "통합됨",
};

/** 쟁점이 어디까지 왔는지. */
export function pointLabel({ status, moves = 0 }: Point): string {
  if (status === "settled") return "정리됨";
  if (status === "contested") return "의견 갈림";
  return moves > 0 ? "논의 중" : "논의 전";
}

/** 무엇을 중시하는 사람인지. 왜 의견이 다른지 알 수 있게 한다. */
export const describeView = ({ role, perspective }: Participant): string =>
  role === "moderator" ? ROLE_LABELS.moderator : `${perspective.lens} 관점`;

/** "서도현 (이직 3회)" → "서도현" */
export function shortName(raw: string): string {
  return raw.split(/\s*\(/)[0].trim() || raw;
}
