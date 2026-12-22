// 세션·블루프린트·참여자·회의록·프리셋 계약 및 검증기.
import type { Decision } from "./decision";
import type { QaBoardItem } from "./qa";
import type {
  DiscussionFrame,
  Evidence,
  ForumStage,
  Issue,
  IssueSummary,
  StageEvent,
} from "./turn";
import type { VenueTheme } from "./venue";
import { type CharacterActionState, isNonEmptyString, type PROTOCOL_SCHEMA_VERSION } from "./wire";

export const EXECUTION_MODES = [
  "sequential",
  "blind_parallel",
  "interactive_debate",
  "board_prioritized",
] as const;
type ExecutionMode = (typeof EXECUTION_MODES)[number];

export const ARTIFACT_KEYS = [
  "discussion_frame",
  "presentation_evidence",
  "debate_positions",
  "qa_answers",
  "proceedings",
] as const;
type ArtifactKey = (typeof ARTIFACT_KEYS)[number];

/** 발언을 쓰는 쪽. demo는 예시 대본, 나머지는 서비스가 부르는 모델 등급이다 (ADR-0015). */
export const ENGINES = ["demo", "light", "standard", "deep"] as const;
export type Engine = (typeof ENGINES)[number];

export const CONTROL_MODES = ["auto_mode", "manual_intervention"] as const;
export type ControlMode = (typeof CONTROL_MODES)[number];

export const SESSION_STATUSES = ["draft", "running", "paused", "completed"] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const PARTICIPANT_ROLES = [
  "keynote_speaker",
  "presenter",
  "guest_panelist",
  "moderator",
  "audience",
] as const;
export type ParticipantRole = (typeof PARTICIPANT_ROLES)[number];

interface StageBlueprintItem {
  stage: ForumStage;
  label: string;
  purpose: string;
}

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

export interface PhaseSpec {
  id: string;
  stage: ForumStage;
  title: string;
  purpose: string;
  execution_mode: ExecutionMode;
  required_artifact: ArtifactKey;
  allow_dynamic_next: boolean;
}

export interface ForumBlueprint {
  id: string;
  name: string;
  phases: PhaseSpec[];
}

export interface Perspective {
  domain: string;
  lens: string;
  stance?: string;
  provocation_level: number;
}

export interface Participant {
  id: string;
  name: string;
  role: ParticipantRole;
  subtopic?: string;
  perspective: Perspective;
}

export interface ForumProceedings {
  id: string;
  session_id: string;
  schema_version: typeof PROTOCOL_SCHEMA_VERSION;
  topic: string;
  frame: DiscussionFrame;
  key_evidence?: Evidence[];
  issues?: Issue[];
  agreements?: string[];
  open_tradeoffs?: string[];
  top_qa?: QaBoardItem[];
  spinoff_seed_topics?: string[];
  decision?: Decision;
  created_at: string;
}

export interface ForumSession {
  id: string;
  /** 없는 기록은 예시 대본(demo)으로 본다. */
  engine?: Engine;
  schema_version: typeof PROTOCOL_SCHEMA_VERSION;
  topic: string;
  blueprint: ForumBlueprint;
  current_phase_index: number;
  current_stage: ForumStage;
  control_mode: ControlMode;
  venue_theme?: VenueTheme;
  status: SessionStatus;
  participants: Participant[];
  frame?: DiscussionFrame;
  proceedings?: ForumProceedings;
  created_at: string;
  updated_at: string;
}

export interface SessionSnapshot {
  session: ForumSession;
  frame?: DiscussionFrame;
  issue_summaries?: IssueSummary[];
  stage_events?: StageEvent[];
  qa_items?: QaBoardItem[];
  proceedings?: ForumProceedings;
}

export interface ForumPreset {
  id: string;
  title: string;
  topic: string;
  description: string;
  venue_theme?: VenueTheme;
  tension_axes: string[];
  core_questions: string[];
  participants: Participant[];
  default_frame: DiscussionFrame;
  seed_qa_items: QaBoardItem[];
}

/** 무대에서 고른 연사. side는 연사를 가리지 않고 정보 창을 놓을 쪽이다. */
export interface ActorSelection {
  participant: Participant;
  actionState: CharacterActionState;
  innerThought?: string;
  side: "left" | "right";
}

/**
 * FORUM-003: Validates that a lineup has valid participants and at least two
 * active debaters (presenter or guest_panelist) with distinct lenses.
 */
export function validateLineupDiversity(participants: readonly Participant[]): string | null {
  const seenIds = new Set<string>();
  const distinctLenses = new Set<string>();
  let activeDebaters = 0;

  for (const participant of participants) {
    if (!isNonEmptyString(participant.id)) return "participant id must not be empty";
    if (!isNonEmptyString(participant.name)) {
      return `participant ${participant.id} name must not be empty`;
    }
    if (seenIds.has(participant.id)) return `duplicate participant id: ${participant.id}`;
    seenIds.add(participant.id);

    const provocation = participant.perspective.provocation_level;
    if (provocation < 0 || provocation > 100) {
      return `participant ${participant.id} provocation_level must be between 0 and 100`;
    }

    if (participant.role === "presenter" || participant.role === "guest_panelist") {
      activeDebaters += 1;
      const lens = participant.perspective.lens.trim().toLowerCase();
      if (!lens) return `active debater ${participant.id} must define a perspective lens`;
      distinctLenses.add(lens);
    }
  }

  if (activeDebaters < 2) {
    return "lineup requires at least 2 active debaters (presenter or guest_panelist)";
  }
  if (distinctLenses.size < 2) {
    return "active debaters must hold at least 2 distinct perspective lenses";
  }

  return null;
}

/**
 * FORUM-001: Validates advancing from currentIndex to nextIndex in a blueprint.
 */
export function validateAdvance(
  blueprint: ForumBlueprint,
  currentIndex: number,
  nextIndex: number,
  produced: Partial<Record<ArtifactKey, boolean>>,
  userOverride = false,
): string | null {
  if (blueprint.phases.length === 0) return "blueprint has no phases";
  if (currentIndex < 0 || currentIndex >= blueprint.phases.length) {
    return `current phase index out of range: ${currentIndex}`;
  }
  if (nextIndex < 0 || nextIndex >= blueprint.phases.length) {
    return `next phase index out of range: ${nextIndex}`;
  }

  const currentPhase = blueprint.phases[currentIndex];
  if (!userOverride && nextIndex !== currentIndex + 1) {
    return `cannot skip phase from ${currentIndex} to ${nextIndex} without user override`;
  }
  if (!produced[currentPhase.required_artifact]) {
    return `missing required artifact for phase ${currentPhase.id}: ${currentPhase.required_artifact}`;
  }

  return null;
}
