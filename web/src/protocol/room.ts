// 방 계약 (DATA-004). 단계·할 일·추천은 서버가 정하고, 화면은 받은 값을 보여 주기만 한다.
import type { Point } from "./board";
import type { Decision } from "./decision";
import type { Visits } from "./visits";

export interface Room {
  id: string;
  title: string;
  /** 추천이 나오면 묻지 않고 진행한다. */
  auto: boolean;
}

export type AiState = "new" | "resting" | "called" | "working";

export interface RoomAi extends Visits {
  id: string;
  name: string;
  app: string;
  state: AiState;
  /** 한 번 연결한 내 AI의 번호. 어느 방에서나 같다. */
  companion?: string;
  /** PC의 AI가 지키는 관점. */
  lens?: string;
  /** 서버가 지금 답을 기다리기 시작한 때. */
  since?: string;
  /** 이 PC의 AI가 지금 답할 수 없는 이유와 할 일. */
  problem?: string;
}

export interface Voice {
  ai: string;
  seq: number;
  gist: string;
  pass?: boolean;
  /** 추천안이 나온 뒤에 온 의견. */
  after?: boolean;
  /** 한 줄 요약 뒤에 긴 글이 있다. */
  more?: boolean;
  /** 반론한 의견의 번호. 있으면 points에도 같은 번호의 쟁점이 있다. */
  on?: number;
  evidence?: string[];
}

export interface JobPlan {
  to: string;
  title: string;
  done_when: string;
}

export interface Job extends JobPlan {
  status: "assigned" | "blocked" | "reported" | "done";
  gist?: string;
  /** 답의 본문. 짧을 때만 함께 온다. 길면 more이고 보고에서 읽는다. */
  text?: string;
  report?: number;
  more?: boolean;
  evidence?: string[];
  /** 결과 파일의 이름. 내용은 보고(report)에 있다. */
  files?: string[];
  /** 답을 받지 못해 막혔다. 다시 시도하면 된다. */
  failed?: boolean;
  /** 나눠 한 일을 하나로 합치는 마지막 일. */
  combines?: boolean;
}

export interface Ask {
  seq: number;
  at: string;
  text: string;
  notes?: string[];
  stage: "lead" | "opinion" | "rebut" | "reply" | "brief" | "choose" | "work" | "closed";
  stage_at: string;
  crew?: string[];
  /** 바로 받은 AI(FORUM-017). */
  lead?: string;
  /** 받은 AI가 일을 나누거나 의논을 열며 한 말. */
  says?: Voice;
  /** 기다리지 않지만, 오면 의견을 더할 AI. */
  later?: string[];
  opinions?: Voice[];
  rebuts?: Voice[];
  points?: Point[];
  organizer?: string;
  decision?: Decision;
  /** 대안마다 누가 무엇을 할지. 고르는 동안에만 온다. */
  plans?: Record<string, JobPlan[] | null>;
  chosen?: string;
  jobs?: Job[];
  stopped?: boolean;
  /** 답하지 못한 AI와 이유. */
  troubles?: Voice[];
  /** 답할 AI가 남지 않아 이 단계에서 멈췄다. 모인 의견은 그대로 있다. */
  stuck?: boolean;
  /** 사용자가 답해야 다음으로 간다. 화면 제목과 강조가 이 값만 본다. */
  yours?: boolean;
}

export interface RoomView {
  room: Room;
  seq: number;
  /** 이 갱신이 딛고 있는 번호. 있으면 asks에는 그 뒤에 바뀐 것만 있다. */
  since?: number;
  ais: RoomAi[];
  asks: Ask[];
  /** 나간 AI까지, 모든 AI의 이름. */
  names: Record<string, string>;
  /** 진행 중인 일이 누구를 기다리는지. */
  waits: Record<string, string[]>;
  /** 그 AI 없이 진행하는 시각. */
  due: Record<string, string>;
}

/** 가진 화면에 갱신을 합친다. 딛고 있는 것이 없으면 null을 주어 통째로 다시 받게 한다. */
export function mergeRoom(prev: RoomView | null, next: RoomView): RoomView | null {
  if (!next.since) return next;
  if (prev?.room.id !== next.room.id || prev.seq < next.since) return null;
  const asks = new Map([...prev.asks, ...next.asks].map((ask) => [ask.seq, ask]));
  return { ...next, since: undefined, asks: [...asks.values()].sort((a, b) => a.seq - b.seq) };
}

export interface AiSeat {
  ai: { id: string; name: string };
  /** 이번에 새로 연결했을 때만, 한 번 보여 주는 열쇠. */
  key?: string;
  room: RoomView;
}

export interface ResultFile {
  name: string;
  content: string;
}

export interface Post {
  from: string;
  gist?: string;
  body?: string;
  files?: ResultFile[];
}

/** 방 주인의 지시 하나. */
export interface OwnerAct {
  kind: "ask" | "add" | "choose" | "confirm" | "redo" | "hand_off" | "skip" | "stop" | "retry";
  ask?: number;
  job?: number;
  to?: string;
  body?: string;
  option?: string;
}

export const EXAMPLE_APP = "example";
export const EXAMPLE_NAMES = ["차분이", "번쩍이"] as const;

/** 의견이 하나라도 있으면 오지 않는 AI를 두고 갈 수 있다. */
export function canSkip(ask: Ask): boolean {
  if (ask.stage === "opinion") return (ask.opinions ?? []).length > 0;
  return (
    ask.stage === "rebut" ||
    ask.stage === "reply" ||
    (ask.stage === "brief" && (ask.crew ?? []).length > 1)
  );
}

/** 서버가 오지 않는 AI를 빼고 진행할 때가 지났는지. 누가 볼 때 진행되므로 화면이 다시 묻는다. */
export const isOverdue = (view: RoomView | null, now: number): boolean =>
  Object.values(view?.due ?? {}).some((due) => now >= Date.parse(due));

/** 사람이 읽는 문서 이름. 저장할 때만 쓰는 확장자는 감춘다. */
export const titleOfFile = (name: string): string => name.replace(/\.(md|markdown|txt)$/i, "");
