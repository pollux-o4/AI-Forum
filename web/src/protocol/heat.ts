import type { StageEvent } from "./forum";

const BASE_HEAT = 20;

/** 논쟁 열기(0..100). 화면의 모든 열기 표시는 이 값을 쓴다. */
export function computeForumHeat(events: readonly StageEvent[]): number {
  const heat = events.reduce((sum, e) => sum + (e.choreography?.heat_delta ?? 0), BASE_HEAT);
  return Math.max(0, Math.min(100, Math.round(heat)));
}

/** 숫자 대신 보여 주는 열기의 말. */
export function heatWord(heat: number): string {
  if (heat < 35) return "차분해요";
  return heat < 70 ? "달아올라요" : "뜨거워요";
}
