// 아치창의 모양과, 그 창으로 든 볕이 떨어지는 자리. 창과 바닥 그림자가 같은 규칙을 쓴다.
import { wrap } from "../../raster/surface";

export const WINDOW = { cx: 240, top: 8, r: 116, foot: 126 } as const;
export const SPRING = WINDOW.top + WINDOW.r;

/** 아치창 유리의 창살 자리인지. 창과 바닥에 비친 그림자가 같은 규칙을 쓴다. */
export function onMullion(x: number, y: number): boolean {
  const dx = x - WINDOW.cx;
  if (y >= SPRING - 34) return wrap(dx + 14, 29) < 2 || wrap(y - 10, 26) < 1.5;
  const angle = Math.atan2(SPRING - 34 - y, dx);
  const radius = Math.hypot(dx, SPRING - 34 - y);
  return Math.abs(Math.sin(angle * 5)) * radius < 5 || Math.abs(radius - 52) < 1.2;
}

/** 창에서 들어온 볕이 표면의 어디에 떨어지는지. */
export function sunGate(x: number, y: number, z: number): number {
  if (z > 0.8) return 0;
  // 앞에 놓인 가구의 앞면은 빛을 비스듬히만 받는다.
  if (y >= 150 && z > 0.341 && z < 0.44) return 0.32;
  if (y >= 150 && y < 211 && z < 0.7) {
    const v = (y - 150) / 60;
    const u = (x - 262 - v * 46) / (0.95 + v * 0.5) + WINDOW.cx;
    if (Math.abs(u - WINDOW.cx) > 104) return 0.04;
    return wrap(u - WINDOW.cx + 14, 29) < 4 || wrap(v * 100, 33) < 4 ? 0.12 : 1;
  }
  const lane = y - (x - 350) * 0.62;
  if (x > 352 && lane > 28 && lane < 112) return wrap(lane, 21) < 4 ? 0.15 : 0.85;
  return 0.1;
}
