// 포럼 단계·발언·프레임·쟁점 요약·개입 이벤트 계약 및 검증기.
import { isNonEmptyString, PROTOCOL_SCHEMA_VERSION } from "./wire";

export const FORUM_STAGES = ["keynote", "presentation", "panel", "qa"] as const;
export type ForumStage = (typeof FORUM_STAGES)[number];

export const FRAME_AUTHORS = ["user", "moderator_ai", "keynote_speaker"] as const;
export type FrameAuthor = (typeof FRAME_AUTHORS)[number];

export const SPEECH_ACTS = [
  "frame",
  "present",
  "claim",
  "rebuttal",
  "evidence",
  "question",
  "synthesis",
  "concession",
  "answer",
] as const;
export type SpeechAct = (typeof SPEECH_ACTS)[number];

export const INTERVENTION_KINDS = [
  "pause",
  "resume",
  "select_speaker",
  "inject_issue",
  "summon_guest",
  "direct_rebuttal",
  "adjust_tone",
  "insert_phase",
  "advance_phase",
  "user_speech",
] as const;
export type InterventionKind = (typeof INTERVENTION_KINDS)[number];

export interface DiscussionFrame {
  id: string;
  session_id: string;
  schema_version: typeof PROTOCOL_SCHEMA_VERSION;
  framed_by: FrameAuthor;
  core_questions: string[];
  scope_and_rules?: string[];
  subtopics?: string[];
  tension_axes?: string[];
  created_at: string;
}

export interface Evidence {
  id: string;
  summary: string;
  source_ref?: string;
}

export interface Issue {
  id: string;
  title: string;
  description?: string;
  raised_by: string;
}

export interface IssueSummary {
  id: string;
  session_id: string;
  schema_version: typeof PROTOCOL_SCHEMA_VERSION;
  speaker_id: string;
  subtopic: string;
  summary: string;
  evidence: Evidence[];
  issues: Issue[];
  created_at: string;
}

export interface StageChoreography {
  spotlight_id: string;
  focus_target?: string;
  heat_delta: number;
  reactions?: Record<string, string>;
}

export interface StageEvent {
  id: string;
  session_id: string;
  schema_version: typeof PROTOCOL_SCHEMA_VERSION;
  seq: number;
  phase_id: string;
  stage: ForumStage;
  speaker_id: string;
  speech_act: SpeechAct;
  target_id?: string;
  issue_id?: string;
  summary: string;
  body: string;
  inner_thought?: string;
  choreography?: StageChoreography;
  token_count: number;
  timestamp: string;
}

export interface Intervention {
  id: string;
  session_id: string;
  schema_version: typeof PROTOCOL_SCHEMA_VERSION;
  kind: InterventionKind;
  target_id?: string;
  content?: string;
  tone_offset?: number;
  payload?: Record<string, unknown>;
  timestamp: string;
}

/**
 * DATA-001: Validates an issue summary artifact.
 */
export function validateIssueSummary(summary: IssueSummary): string | null {
  if (!isNonEmptyString(summary.id)) return "issue summary id must not be empty";
  if (!isNonEmptyString(summary.session_id)) return "issue summary session_id must not be empty";
  if (summary.schema_version !== PROTOCOL_SCHEMA_VERSION) {
    return `unsupported schema_version: ${summary.schema_version}`;
  }
  if (!isNonEmptyString(summary.speaker_id)) return "issue summary speaker_id must not be empty";
  if (!isNonEmptyString(summary.subtopic)) return "issue summary subtopic must not be empty";
  if (!isNonEmptyString(summary.summary)) return "issue summary text must not be empty";
  if (!isNonEmptyString(summary.created_at)) return "issue summary created_at must not be empty";
  if (summary.evidence.length === 0) {
    return "issue summary must include at least one evidence item";
  }
  if (summary.issues.length === 0) {
    return "issue summary must include at least one issue item";
  }
  return null;
}
