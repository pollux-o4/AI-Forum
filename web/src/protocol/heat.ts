import type { StageEvent } from "./forum";

const BASE_HEAT = 20;

/** 논쟁 열기(0..100). 무대의 조명과 객석이 이 값을 따른다. */
export function computeForumHeat(events: readonly StageEvent[]): number {
  const heat = events.reduce((sum, e) => sum + (e.choreography?.heat_delta ?? 0), BASE_HEAT);
  return Math.max(0, Math.min(100, Math.round(heat)));
}
