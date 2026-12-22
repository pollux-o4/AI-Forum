// 유리 너머 바다와 온실 뼈대.
import { blotch, type Ink, type Plate } from "../../raster/plate";
import { hash2, LOGICAL_W, wrap } from "../../raster/surface";
import { HORIZON, pane, SILL, SUN_X } from "./layout";
import { CLAY, IRON, SEA, SKY } from "./palette";

const RIBS = [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8] as const;

export function paintView(p: Plate): void {
  const sky: Ink = { ramp: SKY, tone: 0, z: 1, unlit: true };
  p.rect(0, 0, LOGICAL_W, HORIZON, sky, (x, y, o) => {
    const glow = Math.max(0, 1 - Math.hypot((x - SUN_X) / 260, (y - 78) / 100));
    const band = blotch(x * 0.55, y * 4.2, 34, 12);
    o.tone =
      0.2 + (y / HORIZON) * 0.36 + glow * 0.42 + (band > 0.6 ? 0.13 : band < 0.3 ? -0.09 : 0);
  });
  p.ball(SUN_X, 80, 11, 11, { ...sky, tone: 1 });
  p.rect(
    0,
    HORIZON,
    LOGICAL_W,
    SILL - HORIZON,
    { ramp: SEA, tone: 0, z: 1, unlit: true },
    (x, y, o) => {
      const v = (y - HORIZON) / (SILL - HORIZON);
      const path = Math.abs(x - SUN_X) < 8 + v * 26;
      const wave = hash2(Math.floor(x / (4 + v * 7)), y, 8);
      o.tone = 0.42 - v * 0.24 + (path ? 0.28 : 0) + (wave > 0.7 ? 0.13 : 0);
    },
  );
  // 곶과 등대, 먼 섬.
  const land: Ink = { ramp: SKY, tone: 0.02, z: 1, unlit: true };
  for (let x = 330; x < LOGICAL_W; x += 1) {
    const rise = 5 + ((x - 330) / 150) * 20 + blotch(x, 0, 16, 9) * 8;
    p.rect(x, Math.round(HORIZON + 3 - rise), 1, Math.ceil(rise), {
      ...land,
      tone: blotch(x, 0, 9, 3) * 0.12,
    });
  }
  for (let x = 176; x < 250; x += 1) {
    const rise = 9 * Math.sin(((x - 176) / 74) * Math.PI) + blotch(x, 0, 11, 2) * 3;
    p.rect(x, Math.round(HORIZON - rise), 1, Math.ceil(rise), { ...land, tone: 0.17 });
  }
  p.rect(436, 60, 5, 24, { ramp: SKY, tone: 0.62, z: 1, unlit: true });
  p.rect(436, 67, 5, 4, { ramp: CLAY, tone: 0.6, z: 1, unlit: true });
  p.rect(435, 55, 7, 5, { ramp: IRON, tone: 0.3, z: 1, unlit: true });
  p.rect(437, 56, 3, 3, { ...sky, tone: 1 });
}

export function paintGlasshouse(p: Plate): void {
  const iron: Ink = { ramp: IRON, tone: 0.16, z: 0.7 };
  const thin: Ink = { ...iron, tone: 0.42, z: 0.76 };
  // 지붕: 가운데 꼭짓점에서 벽으로 휘어 내려오는 살과 가로 고리.
  for (const i of RIBS) {
    const foot = -55 + i * 74;
    const crown = 240 + (foot - 240) * 0.3;
    let from = { x: crown, y: -2 };
    for (let k = 1; k <= 14; k += 1) {
      const f = k / 14;
      const to = { x: crown + (foot - crown) * f ** 1.5, y: f * 60 - 2 };
      p.tube(from, to, 1, 1, iron);
      from = to;
    }
  }
  for (const [y, sag] of [
    [2, 10],
    [16, 12],
    [33, 13],
  ]) {
    for (let x = 0; x < LOGICAL_W; x += 1) {
      const n = (x - 240) / 240;
      p.put(x, y + (1 - n * n) * -sag + sag, thin);
    }
  }
  // 도리와 주름 장식.
  p.ledge(0, 57, LOGICAL_W, 5, { ...iron, tone: 0.1, z: 0.6 });
  p.rect(0, 62, LOGICAL_W, 5, { ...iron, tone: 0.12, z: 0.62 }, (x, y, o) => {
    const at = wrap(x, 8) - 4;
    o.skip = y > 63 && Math.abs(at) > 4 - (y - 62) * 0.8;
    if (y === 63 && at === 0) o.tone = 0.5;
  });
  for (let x = 0; x < LOGICAL_W; x += 1) {
    if (pane(x) < 1) p.rect(x, 67, 1, SILL - 67, thin);
    p.put(x, 84, thin);
    p.put(x, 110, { ...thin, tone: 0.34 });
  }
  for (const x of [92, 388]) {
    p.tube({ x, y: 58 }, { x, y: 152 }, 3.2, 3.2, { ...iron, tone: 0.12, z: 0.5 });
    p.ledge(x - 6, 62, 13, 3, { ...iron, tone: 0.2, z: 0.48 });
    p.ledge(x - 5, 148, 11, 4, { ...iron, tone: 0.2, z: 0.48 });
    for (const side of [-1, 1]) {
      for (let a = 0; a <= 22; a += 1) {
        const r = (a / 22) * (Math.PI / 2);
        const at = { x: x + side * (18 - 15 * Math.cos(r)), y: 78 - 13 * Math.sin(r) };
        p.rect(Math.round(at.x), Math.round(at.y), 2, 2, { ...iron, z: 0.52 });
      }
    }
  }
}
