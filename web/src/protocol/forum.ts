export const PROTOCOL_SCHEMA_VERSION = "1.0.0" as const;

export const FORUM_STAGES = ["keynote", "presentation", "panel", "qa"] as const;

export const EXECUTION_MODES = [
  "sequential",
  "blind_parallel",
  "interactive_debate",
  "board_prioritized",
] as const;

export const ARTIFACT_KEYS = [
  "discussion_frame",
  "presentation_evidence",
  "debate_positions",
  "qa_answers",
  "proceedings",
] as const;

export const CONTROL_MODES = ["auto_mode", "manual_intervention"] as const;

export const SESSION_STATUSES = ["draft", "running", "paused", "completed"] as const;

export const PARTICIPANT_ROLES = [
  "keynote_speaker",
  "presenter",
  "guest_panelist",
  "moderator",
  "audience",
] as const;

export const FRAME_AUTHORS = ["user", "moderator_ai", "keynote_speaker"] as const;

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

export const QUESTION_KINDS = ["counter_opinion", "deeper_question", "follow_up"] as const;

export const CONTRIBUTION_KINDS = [
  "experience",
  "alternative",
  "social_convention",
  "belief",
  "heuristic",
] as const;

export const QA_ITEM_STATUSES = ["open", "answered", "merged", "deferred"] as const;

export const MCP_TOOL_NAMES = [
  "join_forum",
  "get_stage_context",
  "submit_speech",
  "submit_issue_summary",
  "list_qa_board",
  "answer_qa_item",
] as const;

export const VENUE_THEMES = ["hd2d_hall", "twilight_studio", "cyber_neon"] as const;

export type ForumStage = (typeof FORUM_STAGES)[number];
export type ExecutionMode = (typeof EXECUTION_MODES)[number];
export type ArtifactKey = (typeof ARTIFACT_KEYS)[number];
export type ControlMode = (typeof CONTROL_MODES)[number];
export type SessionStatus = (typeof SESSION_STATUSES)[number];
export type ParticipantRole = (typeof PARTICIPANT_ROLES)[number];
export type FrameAuthor = (typeof FRAME_AUTHORS)[number];
export type SpeechAct = (typeof SPEECH_ACTS)[number];
export type InterventionKind = (typeof INTERVENTION_KINDS)[number];
export type QuestionKind = (typeof QUESTION_KINDS)[number];
export type ContributionKind = (typeof CONTRIBUTION_KINDS)[number];
export type QaItemStatus = (typeof QA_ITEM_STATUSES)[number];
export type McpToolName = (typeof MCP_TOOL_NAMES)[number];
export type VenueTheme = (typeof VENUE_THEMES)[number];

interface VenueDescriptor {
  id: VenueTheme;
  name: string;
  subtitle: string;
  badge: string;
  accent: string;
  tags: readonly string[];
}

export const VENUE_CATALOG: readonly VenueDescriptor[] = [
  {
    id: "hd2d_hall",
    name: "HD-2D 클래식 대강당",
    subtitle: "프로시니엄 아치, 촛불 벽등, 참나무 마루 위 따뜻한 골든 갓레이의 정통 의정 무대",
    badge: "Classic",
    accent: "#f59e0b",
    tags: ["벨벳 커튼", "골든 갓레이", "황동 전광판"],
  },
  {
    id: "twilight_studio",
    name: "2.5D 노을 스튜디오",
    subtitle: "파노라마 노을 바다와 등대·유람선이 보이는 밝고 생동감 넘치는 라이브 토크 스튜디오",
    badge: "Studio",
    accent: "#22d3ee",
    tags: ["노을 해안", "아쿠아 LED", "몬스테라"],
  },
  {
    id: "cyber_neon",
    name: "시네마틱 네온 포럼",
    subtitle:
      "비 내리는 메가시티 스카이라인, 젖은 흑요석 반사 바닥, 반박 아크가 교차하는 심야 토론장",
    badge: "Cyber",
    accent: "#ff2e93",
    tags: ["네온 빗줄기", "홀로 프리즘", "전기 반박 아크"],
  },
] as const;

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

export interface PresentationArtifact {
  id: string;
  session_id: string;
  schema_version: typeof PROTOCOL_SCHEMA_VERSION;
  speaker_id: string;
  subtopic: string;
  monologue: string;
  evidence: Evidence[];
  issues: Issue[];
  summary?: string;
  created_at: string;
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

export interface ReusableTurnState {
  participant_id: string;
  turn_thread_id: string;
  turn_count: number;
  memory_digest: string;
  active_claims?: string[];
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

export interface AudienceContribution {
  id: string;
  author_id: string;
  kind: ContributionKind;
  body: string;
  created_at?: string;
}

export interface HigherOrderAnswer {
  speaker_id: string;
  convention_audit?: string;
  tradeoff_analysis?: string;
  elevated_synthesis: string;
  referenced_contributions?: string[];
  answered_at?: string;
}

export interface QaBoardItem {
  id: string;
  session_id?: string;
  schema_version?: typeof PROTOCOL_SCHEMA_VERSION;
  issue_id?: string;
  kind: QuestionKind;
  prompt: string;
  contributions?: AudienceContribution[];
  upvotes: number;
  priority_score?: number;
  merged_from?: string[];
  status?: QaItemStatus;
  answer?: HigherOrderAnswer;
  created_at?: string;
  updated_at?: string;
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
  created_at: string;
}

export interface ForumSession {
  id: string;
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

export interface McpAgentBridge {
  schema_version: typeof PROTOCOL_SCHEMA_VERSION;
  tool: McpToolName;
  session_id: string;
  participant_id: string;
  request_id: string;
  payload?: Record<string, unknown>;
  timestamp: string;
}

export interface SessionSnapshot {
  session: ForumSession;
  frame?: DiscussionFrame;
  issue_summaries?: IssueSummary[];
  stage_events?: StageEvent[];
  qa_items?: QaBoardItem[];
  proceedings?: ForumProceedings;
}

function isNonEmptyString(value: string | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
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
    if (!isNonEmptyString(participant.id)) {
      return "participant id must not be empty";
    }
    if (!isNonEmptyString(participant.name)) {
      return `participant ${participant.id} name must not be empty`;
    }
    if (seenIds.has(participant.id)) {
      return `duplicate participant id: ${participant.id}`;
    }
    seenIds.add(participant.id);

    const provocation = participant.perspective.provocation_level;
    if (provocation < 0 || provocation > 100) {
      return `participant ${participant.id} provocation_level must be between 0 and 100`;
    }

    if (participant.role === "presenter" || participant.role === "guest_panelist") {
      activeDebaters += 1;
      const lens = participant.perspective.lens.trim().toLowerCase();
      if (!lens) {
        return `active debater ${participant.id} must define a perspective lens`;
      }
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
  if (blueprint.phases.length === 0) {
    return "blueprint has no phases";
  }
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

/**
 * DATA-001: Validates a Q&A board item and any attached audience contributions.
 */
export function validateQaItem(item: QaBoardItem): string | null {
  if (!isNonEmptyString(item.id)) {
    return "qa item id must not be empty";
  }
  if (!isNonEmptyString(item.prompt)) {
    return "qa item prompt must not be empty";
  }
  if (!QUESTION_KINDS.includes(item.kind)) {
    return `invalid qa item kind: ${item.kind}`;
  }
  if (item.upvotes < 0) {
    return "qa item upvotes must be non-negative";
  }
  if (item.priority_score !== undefined && item.priority_score < 0) {
    return "qa item priority_score must be non-negative";
  }
  if (item.status !== undefined && !QA_ITEM_STATUSES.includes(item.status)) {
    return `invalid qa item status: ${item.status}`;
  }

  if (item.contributions) {
    for (const contribution of item.contributions) {
      if (!isNonEmptyString(contribution.id)) {
        return "audience contribution id must not be empty";
      }
      if (!isNonEmptyString(contribution.body)) {
        return `audience contribution ${contribution.id} body must not be empty`;
      }
      if (!CONTRIBUTION_KINDS.includes(contribution.kind)) {
        return `invalid audience contribution kind: ${contribution.kind}`;
      }
    }
  }

  return null;
}

/**
 * DATA-001: Validates an issue summary artifact.
 */
export function validateIssueSummary(summary: IssueSummary): string | null {
  if (!isNonEmptyString(summary.id)) {
    return "issue summary id must not be empty";
  }
  if (!isNonEmptyString(summary.session_id)) {
    return "issue summary session_id must not be empty";
  }
  if (summary.schema_version !== PROTOCOL_SCHEMA_VERSION) {
    return `unsupported schema_version: ${summary.schema_version}`;
  }
  if (!isNonEmptyString(summary.speaker_id)) {
    return "issue summary speaker_id must not be empty";
  }
  if (!isNonEmptyString(summary.subtopic)) {
    return "issue summary subtopic must not be empty";
  }
  if (!isNonEmptyString(summary.summary)) {
    return "issue summary text must not be empty";
  }
  if (!isNonEmptyString(summary.created_at)) {
    return "issue summary created_at must not be empty";
  }
  if (summary.evidence.length === 0) {
    return "issue summary must include at least one evidence item";
  }
  if (summary.issues.length === 0) {
    return "issue summary must include at least one issue item";
  }

  return null;
}

export const WS_MESSAGE_TYPES = [
  "snapshot",
  "stage_event",
  "session_update",
  "qa_update",
  "proceedings",
  "error",
] as const;
export type WsMessageType = (typeof WS_MESSAGE_TYPES)[number];

export interface WsMessage<T = unknown> {
  type: WsMessageType;
  session_id: string;
  schema_version: string;
  seq?: number;
  payload: T;
  timestamp: string;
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

export const CHARACTER_ACTION_STATES = [
  "speaking",
  "listening",
  "noting",
  "raising_hand",
  "applauding",
  "thinking",
  "rebuttal_ready",
] as const;
export type CharacterActionState = (typeof CHARACTER_ACTION_STATES)[number];

export type PerfQualityTier = "full" | "reduced" | "minimal";

export interface PerfTelemetry {
  fps: number;
  p50Ms: number;
  p95Ms: number;
  droppedFrames: number;
  qualityTier: PerfQualityTier;
}

export interface StageCharacterSelection {
  participant: Participant;
  x: number;
  y: number;
  innerThought?: string;
  actionState: CharacterActionState;
}

/**
 * Returns a sorted copy ordered by upvotes desc, then contribution richness desc, then ID asc.
 */
export function prioritizeQaBoard(items: readonly QaBoardItem[]): QaBoardItem[] {
  return [...items].sort((a, b) => {
    if (a.upvotes !== b.upvotes) {
      return b.upvotes - a.upvotes;
    }
    const aLen = a.contributions?.length ?? 0;
    const bLen = b.contributions?.length ?? 0;
    if (aLen !== bLen) {
      return bLen - aLen;
    }
    return a.id.localeCompare(b.id);
  });
}

/**
 * Merges a duplicate Q&A item into a representative item without losing contributions or upvotes.
 */
export function mergeQaItemsLocal(target: QaBoardItem, source: QaBoardItem): QaBoardItem {
  const seen = new Set((target.contributions ?? []).map((c) => c.id));
  const mergedContributions: AudienceContribution[] = [...(target.contributions ?? [])];
  for (const contribution of source.contributions ?? []) {
    if (!seen.has(contribution.id)) {
      mergedContributions.push(contribution);
      seen.add(contribution.id);
    }
  }
  const mergedFrom = [...new Set([...(target.merged_from ?? []), source.id])];
  const upvotes = Math.max(0, target.upvotes + source.upvotes);
  return {
    ...target,
    contributions: mergedContributions,
    upvotes,
    merged_from: mergedFrom,
    priority_score: upvotes + mergedContributions.length * 0.5,
  };
}
