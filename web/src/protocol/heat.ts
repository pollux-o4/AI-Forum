import type { StageEvent } from "./forum";

const BASE_HEAT = 20;

/** 논쟁 열기(0..100). 화면의 모든 열기 표시는 이 값을 쓴다. */
export function computeForumHeat(events: readonly StageEvent[]): number {
  const heat = events.reduce((sum, e) => sum + (e.choreography?.heat_delta ?? 0), BASE_HEAT);
  return Math.max(0, Math.min(100, Math.round(heat)));
}
