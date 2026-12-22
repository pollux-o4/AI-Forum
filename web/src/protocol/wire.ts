// 와이어 프로토콜 공통 상수, MCP/WS 봉투, 캐릭터 상태 및 문자열 검사 헬퍼.
export const PROTOCOL_SCHEMA_VERSION = "1.0.0" as const;

export const MCP_TOOL_NAMES = [
  "join_forum",
  "get_stage_context",
  "submit_speech",
  "submit_issue_summary",
  "list_qa_board",
  "answer_qa_item",
] as const;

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

/** TWIN-002: 무대에서 연사를 놓은 결과로 생기는 의정 명령. */
export type StageCommand =
  { kind: "give_floor"; actorId: string } | { kind: "rebut"; actorId: string; opponentId: string };

export function isNonEmptyString(value: string | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}
