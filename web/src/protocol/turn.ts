// 포럼 단계·발언·프레임·개입 이벤트 계약.
import type { Carried } from "./board";
import type { PROTOCOL_SCHEMA_VERSION } from "./wire";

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
  carried?: Carried;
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
  evidence?: Evidence[];
  raised?: Issue[];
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
