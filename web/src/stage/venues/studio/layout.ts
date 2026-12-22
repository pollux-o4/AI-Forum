// 유리창 칸과 수평선, 해의 자리. 풍경·유리·그림자·물결이 함께 쓴다.
import { blotch } from "../../raster/plate";
import { wrap } from "../../raster/surface";

export const HORIZON = 104;
export const SILL = 132;
export const SUN_X = 96;

export const pane = (x: number) => wrap(x - 18, 37);

/** 유리 지붕과 벽의 살이 바닥에 비스듬한 줄무늬를 만든다. */
export function sunGate(x: number, y: number, z: number): number {
  if (z > 0.8 || y > 238) return 0;
  if (z > 0.341 && z < 0.44) return 0.45;
  const lane = x - (y - SILL) * 0.95;
  const shade = wrap(lane, 37) < 6 || wrap(y + x * 0.12, 27) < 2.5;
  const cloud = blotch(lane, y, 70, 6) > 0.32;
  return shade ? 0.14 : cloud ? 1 : 0.5;
}
