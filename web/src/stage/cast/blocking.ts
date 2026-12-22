// 무대 동선(TWIN-002): 자리 배정, 놓은 위치의 의미, 걷기. 렌더링과 시간에 의존하지 않는 순수 규칙이다.
import type { Participant } from "../../protocol/forum";
import { clamp } from "../raster/surface";
import type { CharacterVariantId } from "./sprites";

/** 배우가 선 바닥의 논리 픽셀 좌표(발끝). */
export interface Point {
  x: number;
  y: number;
}

/** 배우 한 명의 기본 자리. */
export interface Mark {
  participant: Participant;
  variant: CharacterVariantId;
  home: Point;
  seated: boolean;
}

export type Positions = Readonly<Record<string, Point>>;

export type DropIntent =
  | { kind: "rebut"; opponentId: string }
  | { kind: "give_floor" }
  | { kind: "go_home" }
  | { kind: "stand"; at: Point };

export const PODIUM: Point = { x: 128, y: 188 };
export const DESK = { x: 250, w: 176, frontY: 190 } as const;
const MODERATOR_HOME: Point = { x: 222, y: 191 };
const PANEL_Y = 184;
const FLOOR = { x0: 24, x1: 456, y0: 172, y1: 206 } as const;
const REACH = { x: 22, y: 34 } as const;
const HOME_REACH = 14;
const WALK_SPEED = 150;

function panelX(index: number, count: number): number {
  if (count === 1) return 338;
  if (count === 2) return index === 0 ? 302 : 374;
  const margin = count === 3 ? 34 : count === 4 ? 26 : 16;
  const from = DESK.x + margin;
  const to = DESK.x + DESK.w - margin;
  return Math.round(from + (index / (count - 1)) * (to - from));
}

export function assignMarks(participants: readonly Participant[]): Mark[] {
  const speakers = participants.filter((p) => p.role !== "audience");
  const keynote = speakers.find((p) => p.role === "keynote_speaker");
  const moderator = speakers.find((p) => p.role === "moderator");
  const panel = speakers.filter((p) => p !== keynote && p !== moderator);
  return speakers.map((participant): Mark => {
    if (participant === keynote) {
      return { participant, variant: "keynote", home: PODIUM, seated: false };
    }
    if (participant === moderator) {
      return { participant, variant: "moderator", home: MODERATOR_HOME, seated: false };
    }
    const index = panel.indexOf(participant);
    const variant =
      participant.role === "guest_panelist" ? "guest" : index % 2 === 0 ? "founder" : "cto";
    const home = { x: panelX(index, panel.length), y: PANEL_Y };
    return { participant, variant, home, seated: true };
  });
}

export function clampToFloor(p: Point): Point {
  return {
    x: Math.round(clamp(p.x, FLOOR.x0, FLOOR.x1)),
    y: Math.round(clamp(p.y, FLOOR.y0, FLOOR.y1)),
  };
}

const reaches = (a: Point, b: Point) =>
  Math.abs(a.x - b.x) <= REACH.x && Math.abs(a.y - b.y) <= REACH.y;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** 놓은 위치의 의미를 하나로 정한다. 우선순위: 원래 자리 > 연단 > 다른 연사 > 바닥. */
export function resolveDrop(
  marks: readonly Mark[],
  positions: Positions,
  actorId: string,
  at: Point,
): DropIntent {
  const home = marks.find((m) => m.participant.id === actorId)?.home;
  const homeGap = home ? distance(home, at) : Number.POSITIVE_INFINITY;
  if (homeGap <= HOME_REACH) return { kind: "go_home" };
  if (home !== PODIUM && reaches(PODIUM, at)) return { kind: "give_floor" };

  let opponentId: string | null = null;
  let nearest = homeGap;
  for (const { participant, home: seat } of marks) {
    if (participant.id === actorId) continue;
    const spot = positions[participant.id] ?? seat;
    const gap = distance(spot, at);
    if (reaches(spot, at) && gap < nearest) {
      nearest = gap;
      opponentId = participant.id;
    }
  }
  return opponentId ? { kind: "rebut", opponentId } : { kind: "stand", at: clampToFloor(at) };
}

/** 목표를 향해 한 걸음. 마지막에는 정확히 목표에 닿는다. */
export function stepToward(from: Point, to: Point, dt: number): Point {
  const gap = distance(from, to);
  const step = Math.max(WALK_SPEED, gap * 5) * dt;
  if (gap <= step) return to;
  return { x: from.x + ((to.x - from.x) * step) / gap, y: from.y + ((to.y - from.y) * step) / gap };
}

/** 저장된 배치에서 믿을 수 있는 좌표만 남긴다. */
export function parsePlacement(raw: unknown): Record<string, Point> {
  if (typeof raw !== "object" || raw === null) return {};
  const out: Record<string, Point> = {};
  for (const [id, value] of Object.entries(raw)) {
    const { x, y } = (value ?? {}) as Partial<Point>;
    if (typeof x !== "number" || typeof y !== "number") continue;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const at = clampToFloor({ x, y });
    if (at.x === Math.round(x) && at.y === Math.round(y)) out[id] = at;
  }
  return out;
}
