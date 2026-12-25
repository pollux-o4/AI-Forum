// 젖은 바닥과 앞턱까지 움직이지 않는 배경.
import { ground, stoneWall } from "../../raster/masonry";
import { blotch, type Ink, type Plate } from "../../raster/plate";
import { hash2, LOGICAL_H, LOGICAL_W, wrap } from "../../raster/surface";
import { paintBridge, paintCity } from "./city";
import {
  AMBER_GLOW,
  AMBER_WET,
  CONCRETE,
  CYAN_WET,
  PINK_GLOW,
  PINK_WET,
  STEEL,
  WET,
} from "./palette";
import { paintShops } from "./shops";

export function* paintSet(p: Plate): Generator<void, void> {
  paintCity(p);
  yield;
  // 골목 끝 난간과 담.
  stoneWall(
    p,
    { x: 84, y: 126, w: 312, h: 26 },
    { ramp: CONCRETE, tone: 0.12, z: 0.7 },
    { w: 22, h: 9, seed: 6, joints: 0.5 },
  );
  p.ledge(84, 123, 312, 4, { ramp: CONCRETE, tone: 0.32, z: 0.68 });
  paintBridge(p);
  yield;
  paintShops(p);
  yield;
  // 젖은 아스팔트: 줄눈 사이 웅덩이에 네온이 세로로 번진다.
  ground(
    p,
    { top: 152, vanish: 92, tile: 46, near: 0.14 },
    { ramp: WET, tone: 0.1, z: 0.6 },
    ({ x, y, u, v, scale }, o) => {
      const depth = Math.log(1 + v * 2.6) * 4.4;
      const row = Math.floor(depth);
      const slab = u + (row % 2 ? 0.5 : 0);
      const puddle = blotch(x * 0.55, y * 2.3, 26, 17) > 0.52;
      const joint = wrap(slab, 1) * scale < 1 || (depth - row) * 11 < 0.9;
      o.ny = puddle ? -0.95 : -0.6;
      if (puddle) o.tone = 0.05;
      else o.tone = joint ? -0.1 : (hash2(Math.floor(slab), row, 5) - 0.5) * 0.08;
    },
  );
  // 네온은 젖은 바닥에 세로 줄로 길게 번지고, 아래로 갈수록 끊어진다.
  const streak = (cx: number, half: number, ramp: Ink["ramp"], y1: number, seed: number) => {
    for (let x = cx - half; x <= cx + half; x += 1) {
      const lane = hash2(x >> 1, 1, seed);
      const edge = 1 - Math.abs(x - cx) / half;
      const end = 154 + (y1 - 154) * Math.min(1, lane * 0.7 + edge * 0.6);
      for (let y = 154; y < end; y += 1) {
        const v = (y - 154) / (y1 - 154);
        if (hash2(x >> 3, y >> 1, seed) < v * 0.75 || lane < 0.3) continue;
        p.put(x, y, { ramp, tone: 0.24 + 0.6 * edge * lane - v * 0.5, z: 0.5, unlit: true });
      }
    }
  };
  streak(41, 24, PINK_WET, 204, 3);
  streak(62, 12, AMBER_WET, 190, 4);
  streak(412, 12, CYAN_WET, 206, 5);
  streak(448, 15, AMBER_WET, 186, 6);
  streak(240, 58, CYAN_WET, 178, 7);
  for (const x of [113, 339]) {
    p.rect(x - 9, 114, 18, 3, { ramp: STEEL, tone: 0.2, z: 0.5 });
    p.rect(x - 7, 117, 14, 2, { ramp: AMBER_GLOW, tone: 0.95, z: 0.5, unlit: true });
  }
  // 앞턱: 콘크리트 단과 네온 띠.
  p.ledge(0, 209, LOGICAL_W, 4, { ramp: CONCRETE, tone: 0.4, z: 0.42 });
  p.rect(0, 213, LOGICAL_W, 2, { ramp: PINK_GLOW, tone: 0.62, z: 0.4, unlit: true }, (x, _y, o) => {
    o.tone = x % 60 < 3 ? -0.62 : 0;
  });
  p.rect(0, 215, LOGICAL_W, 23, { ramp: CONCRETE, tone: 0.1, z: 0.42 }, (x, y, o) => {
    const inX = wrap(x, 60);
    o.tone = inX === 0 ? -0.14 : inX === 1 ? 0.1 : 0.16 - (y - 215) * 0.012;
    if (y > 228 && (x + y) % 16 < 8) o.tone += 0.07;
  });
  p.rect(0, 238, LOGICAL_W, LOGICAL_H - 238, { ramp: WET, tone: 0, z: 0.4 });
}
