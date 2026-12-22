// 화분과 늘어진 식물.
import { broadLeaf } from "../../raster/flora";
import type { Ink, Plate } from "../../raster/plate";
import { hash2 } from "../../raster/surface";
import { CLAY, IRON, LEAF } from "./palette";

/** 화분에 심은 파초: 줄기와 넓은 잎. */
export function banana(p: Plate, x: number, y: number, size: number, seed: number): void {
  const stem: Ink = { ramp: LEAF, tone: 0.2, z: 0.44 };
  const leaf: Ink = { ramp: LEAF, tone: 0.24, z: 0.42 };
  p.tube({ x, y }, { x: x + 1, y: y - size * 0.62 }, 2.6, 1.6, stem, (_x, py, o) => {
    if (py % 9 === 0) o.tone = -0.14;
  });
  const top = { x: x + 1, y: y - size * 0.6 };
  broadLeaf(
    p,
    top,
    { x: x - size * 0.62, y: y - size * 0.5 },
    size * 0.22,
    size * 0.1,
    { ...leaf, tone: 0.13 },
    seed,
  );
  broadLeaf(
    p,
    top,
    { x: x + size * 0.66, y: y - size * 0.42 },
    size * 0.24,
    size * 0.1,
    { ...leaf, tone: 0.17 },
    seed + 1,
  );
  broadLeaf(
    p,
    top,
    { x: x - size * 0.4, y: y - size * 1.06 },
    size * 0.04,
    size * 0.1,
    leaf,
    seed + 2,
  );
  broadLeaf(
    p,
    top,
    { x: x + size * 0.42, y: y - size * 1.02 },
    size * 0.08,
    size * 0.11,
    leaf,
    seed + 3,
  );
}

export function pot(p: Plate, x: number, y: number, r: number, h: number): void {
  const clay: Ink = { ramp: CLAY, tone: 0.24, z: 0.42 };
  p.tube({ x, y: y - h }, { x, y }, r, r * 0.76, clay);
  p.ledge(Math.round(x - r - 1), Math.round(y - h - 1), Math.round(r * 2 + 3), 3, {
    ...clay,
    tone: 0.34,
    z: 0.41,
  });
}

export function hangingFern(p: Plate, x: number, seed: number): void {
  const cord: Ink = { ramp: IRON, tone: 0.24, z: 0.46 };
  p.line({ x, y: 0 }, { x: x - 6, y: 24 }, cord);
  p.line({ x, y: 0 }, { x: x + 6, y: 24 }, cord);
  p.ball(x, 27, 8, 6, { ramp: CLAY, tone: 0.16, z: 0.45 });
  // 바구니 둘레로 넘쳐 늘어진 잎.
  for (let i = 0; i < 15; i += 1) {
    const f = i / 14 - 0.5;
    const reach = 15 + hash2(i, 1, seed) * 11;
    const tip = { x: x + f * 40, y: 25 + reach * (1.1 - Math.abs(f) * 0.9) };
    const lift = 5 + Math.abs(f) * 16;
    let from = { x: x + f * 12, y: 23 };
    for (let k = 1; k <= 6; k += 1) {
      const t = k / 6;
      const to = {
        x: x + f * 12 + (tip.x - x - f * 12) * t,
        y: 23 + (tip.y - 23) * t * t - lift * 4 * t * (1 - t) * 0.6,
      };
      const ink: Ink = { ramp: LEAF, tone: 0.34 - t * 0.2 + (i % 3) * 0.05, z: 0.44 };
      p.line(from, to, ink, k < 5 ? 2 : 1, -0.3);
      from = to;
    }
  }
}
