// 밤하늘과 먼 건물, 고가 철길.
import { blotch, type Ink, type Plate } from "../../raster/plate";
import { hash2, LOGICAL_W, wrap } from "../../raster/surface";
import { AMBER_GLOW, CYAN_GLOW, NIGHT, PINK_GLOW, STEEL, TOWER } from "./palette";

const BRIDGE = 98;

export function paintCity(p: Plate): void {
  const sky: Ink = { ramp: NIGHT, tone: 0, z: 1, unlit: true };
  p.rect(0, 0, LOGICAL_W, 152, sky, (x, y, o) => {
    const glow = Math.max(0, 1 - Math.hypot((x - 300) / 240, (y - 118) / 96));
    const cloud = blotch(x * 0.6, y * 2.6, 34, 5);
    o.tone = 0.1 + (y / 152) * 0.34 + glow * 0.46 + (cloud > 0.62 ? 0.1 : 0);
  });
  p.ball(94, 30, 15, 15, { ...sky, tone: 0.78 }, (x, y, o) => {
    o.tone = blotch(x, y, 7, 2) > 0.56 ? -0.13 : 0;
  });
  for (const { step, base, reach, tone, z, seed } of [
    { step: 27, base: 34, reach: 44, tone: 0.52, z: 0.95, seed: 3 },
    { step: 35, base: 52, reach: 44, tone: 0.3, z: 0.93, seed: 7 },
    { step: 47, base: 74, reach: 40, tone: 0.06, z: 0.91, seed: 13 },
  ]) {
    for (let i = -1; i * step < LOGICAL_W; i += 1) {
      const x = i * step + Math.floor(hash2(i, 1, seed) * 8);
      const w = Math.floor(step * (0.66 + hash2(i, 2, seed) * 0.3));
      const top = Math.floor(base + hash2(i, 3, seed) * reach);
      const lights = hash2(i, 5, seed) > 0.5 ? AMBER_GLOW : CYAN_GLOW;
      p.rect(x, top, w, 152 - top, { ramp: TOWER, tone, z, unlit: true }, (px, py, o) => {
        o.tone = px - x < 2 ? 0.12 : px - x > w - 3 ? -0.08 : (py - top) * 0.0018;
      });
      if (hash2(i, 4, seed) > 0.45) {
        p.rect(x + 4, top - 5, w - 9, 5, { ramp: TOWER, tone: tone - 0.03, z, unlit: true });
        p.rect(x + (w >> 1), top - 15, 1, 10, { ramp: TOWER, tone: tone + 0.05, z, unlit: true });
        p.put(x + (w >> 1), top - 16, { ramp: PINK_GLOW, tone: 0.7, z, unlit: true });
      }
      for (let wy = top + 5; wy < 150; wy += 5) {
        // 불 켜진 창은 층마다 뭉쳐 있다.
        const floor = hash2(i, wy, seed + 1);
        for (let wx = x + 4; wx < x + w - 4; wx += 4) {
          if (hash2(wx >> 3, wy, seed) * 0.6 + floor * 0.4 < 0.64) continue;
          p.rect(wx, wy, 2, 2, {
            ramp: lights,
            tone: 0.24 + floor * 0.42 - (z - 0.9) * 3,
            z,
            unlit: true,
          });
        }
      }
    }
  }
}

/** 고가 철길: 리벳 박힌 보와 십자 버팀대. */
export function paintBridge(p: Plate): void {
  const steel: Ink = { ramp: STEEL, tone: 0.14, z: 0.66 };
  p.ledge(0, BRIDGE, LOGICAL_W, 4, { ...steel, tone: 0.26 });
  p.rect(0, BRIDGE + 4, LOGICAL_W, 12, steel, (x, y, o) => {
    const at = wrap(x, 24);
    if (at < 2) o.tone = 0.12;
    else if (at === 2) o.tone = -0.14;
    else if (y === BRIDGE + 7 && at % 5 === 0) o.tone = 0.16;
  });
  p.ledge(0, BRIDGE + 16, LOGICAL_W, 3, { ...steel, tone: 0.2 });
  for (const x of [112, 368]) {
    p.rect(x - 7, BRIDGE + 19, 14, 34, { ...steel, z: 0.58 }, (px, py, o) => {
      const inX = px - x + 7;
      o.nx = inX < 3 ? -0.7 : inX > 10 ? 0.7 : 0;
      const cross = Math.abs(((py - BRIDGE - 19) % 17) - inX * 1.2) < 1.6;
      o.tone = cross ? 0.14 : inX > 2 && inX < 11 ? -0.1 : 0.04;
    });
    p.ledge(x - 10, 149, 20, 4, { ...steel, tone: 0.22, z: 0.56 });
  }
}
