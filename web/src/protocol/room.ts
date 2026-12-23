// 방 계약 (DATA-004). 단계·할 일·추천은 서버가 정하고, 화면은 받은 값을 보여 주기만 한다.
import type { Decision } from "./decision";

export interface Room {
  id: string;
  title: string;
  /** 추천이 나오면 묻지 않고 진행한다. */
  auto: boolean;
}

export type AiState = "new" | "resting" | "called" | "working";

export interface RoomAi {
  id: string;
  name: string;
  app: string;
  state: AiState;
  seen_at?: string;
}

export interface Voice {
  ai: string;
  seq: number;
  gist: string;
  pass?: boolean;
  /** 한 줄 요약 뒤에 긴 글이 있다. */
  more?: boolean;
}

export interface JobPlan {
  to: string;
  title: string;
  done_when: string;
}

export interface Job extends JobPlan {
  status: "assigned" | "blocked" | "reported" | "done";
  gist?: string;
  report?: number;
  more?: boolean;
  evidence?: string[];
}

export interface Ask {
  seq: number;
  at: string;
  text: string;
  notes?: string[];
  stage: "opinion" | "rebut" | "brief" | "choose" | "work" | "closed";
  stage_at: string;
  crew?: string[];
  opinions?: Voice[];
  rebuts?: Voice[];
  organizer?: string;
  decision?: Decision;
  /** 대안마다 누가 무엇을 할지. 고르는 동안에만 온다. */
  plans?: Record<string, JobPlan[] | null>;
  chosen?: string;
  jobs?: Job[];
  stopped?: boolean;
}

export interface RoomView {
  room: Room;
  seq: number;
  ais: RoomAi[];
  asks: Ask[];
  /** 나간 AI까지, 모든 AI의 이름. */
  names: Record<string, string>;
  /** 진행 중인 일이 누구를 기다리는지. */
  waits: Record<string, string[]>;
}

export interface AiSeat {
  ai: { id: string; name: string };
  /** 한 번만 보여 주는 열쇠. 이 열쇠가 든 주소가 곧 그 AI의 자리다. */
  key: string;
  room: RoomView;
}

export interface Post {
  from: string;
  gist?: string;
  body?: string;
}

/** 방 주인의 지시 하나. */
export interface OwnerAct {
  kind: "ask" | "add" | "choose" | "confirm" | "redo" | "hand_off" | "skip" | "stop";
  ask?: number;
  job?: number;
  to?: string;
  body?: string;
  option?: string;
}

export const EXAMPLE_APP = "example";
export const EXAMPLE_NAMES = ["차분이", "번쩍이"] as const;

const LAST_WAIT_MIN = 10;
/** domain.StageWait와 같다. */
const STAGE_WAIT_MIN = 40;

/** 사용자가 답해야 다음으로 가는 일인지. 화면 제목과 강조가 이 값만 본다. */
export function needsOwner(ask: Ask): boolean {
  if (ask.stage === "choose") return true;
  return (
    ask.stage === "work" &&
    (ask.jobs ?? []).some((job) => job.status === "blocked" || job.status === "reported")
  );
}

/** 의견이 하나라도 있으면 오지 않는 AI를 두고 갈 수 있다. */
export function canSkip(ask: Ask): boolean {
  if (ask.stage === "opinion") return (ask.opinions ?? []).length > 0;
  return ask.stage === "rebut" || (ask.stage === "brief" && (ask.crew ?? []).length > 1);
}

/** 부른 지 한참 지나, 직접 깨우는 방법을 알려 줄 때가 되었는지. */
export const isSlow = (ask: Ask, now: number): boolean =>
  now - Date.parse(ask.stage_at) > LAST_WAIT_MIN * 60_000;

/** 서버가 오지 않는 AI를 빼고 진행할 때가 지났는지. 누가 볼 때 진행되므로 화면이 다시 묻는다. */
export const isOverdue = (ask: Ask, now: number): boolean =>
  canSkip(ask) && now - Date.parse(ask.stage_at) >= STAGE_WAIT_MIN * 60_000;

const relative = new Intl.RelativeTimeFormat("ko-KR", { numeric: "auto" });

export function describeSince(at: string, now: number): string {
  const minutes = Math.round((Date.parse(at) - now) / 60_000);
  if (minutes > -1) return "방금";
  if (minutes > -60) return relative.format(minutes, "minute");
  if (minutes > -1440) return relative.format(Math.round(minutes / 60), "hour");
  return relative.format(Math.round(minutes / 1440), "day");
}
