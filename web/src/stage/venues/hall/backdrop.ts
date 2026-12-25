// 벽과 바닥, 오르간과 발코니까지 움직이지 않는 배경.

import { column, ground, insideArch, stoneWall } from "../../raster/masonry";
import { blotch, type Ink, type Plate } from "../../raster/plate";
import { hash2, LOGICAL_H, LOGICAL_W, makeRamp, wrap } from "../../raster/surface";
import { trapezoid } from "../kit";
import { BRASS, INK, SKY, STONE, VELVET, WOOD } from "./palette";
import { paintSky, paintWindow } from "./window";

export const FOOTLIGHTS = [58, 119, 180, 300, 361, 422] as const;

function paintOrgan(p: Plate): void {
  const pipes: Ink = { ramp: BRASS, tone: 0.06, z: 0.6 };
  for (let i = 0; i < 6; i += 1) {
    const x = 391 + i * 9;
    const top = 26 + Math.abs(i - 2.5) * 9;
    p.tube({ x, y: top }, { x, y: 122 }, 3.6, 3.6, pipes);
    p.rect(x - 2, 104, 5, 6, { ramp: INK, tone: 0.2, z: 0.6 });
    p.ledge(x - 4, Math.round(top), 9, 2, { ...pipes, tone: 0.2 });
  }
  p.ledge(384, 120, 64, 6, { ramp: WOOD, tone: 0.2, z: 0.57 });
}

function paintLoft(p: Plate): void {
  const dark: Ink = {
    ramp: makeRamp("#1b1426 #2a1e36 #3c2a47 #573a55"),
    tone: 0.42,
    z: 0.86,
  };
  for (let y = 24; y < 86; y += 1) {
    for (let x = 34; x < 98; x += 1) {
      if (insideArch(x, y, 66, 26, 30, 86)) p.put(x, y, dark, (blotch(x, y, 20, 4) - 0.5) * 0.4);
    }
  }
  p.rect(58, 46, 6, 24, { ramp: SKY, tone: 0.2, z: 0.85, unlit: true });
  p.rect(68, 46, 6, 24, { ramp: SKY, tone: 0.32, z: 0.85, unlit: true });
  p.ledge(24, 84, 80, 5, { ramp: WOOD, tone: 0.3, z: 0.6 });
  p.ledge(24, 70, 80, 2, { ramp: BRASS, tone: 0.22, z: 0.58 });
  for (let x = 28; x < 104; x += 7) p.rect(x, 72, 2, 12, { ramp: BRASS, tone: 0.16, z: 0.59 });
  for (const x of [34, 92]) {
    p.poly(
      [
        { x, y: 89 },
        { x: x + 7, y: 89 },
        { x, y: 101 },
      ],
      { ramp: WOOD, tone: 0.12, z: 0.61 },
    );
  }
}

function paintCandelabra(p: Plate, x: number): void {
  const brass: Ink = { ramp: BRASS, tone: 0.16, z: 0.42 };
  p.tube({ x, y: 142 }, { x, y: 196 }, 1.2, 1.6, brass);
  p.ball(x, 160, 2.6, 2.2, brass);
  p.ball(x, 178, 2.2, 1.8, brass);
  p.ledge(x - 6, 196, 13, 3, brass);
  p.line({ x: x - 8, y: 149 }, { x: x + 8, y: 149 }, brass, 2, -0.6);
  for (const dx of [-8, 0, 8]) {
    const y = dx === 0 ? 139 : 145;
    p.rect(x + dx - 1, y, 3, dx === 0 ? 4 : 5, { ramp: SKY, tone: 0.75, z: 0.42, unlit: true });
    p.ledge(x + dx - 2, y + 5, 5, 1, brass);
  }
}

export function* paintSet(p: Plate): Generator<void, void> {
  stoneWall(
    p,
    { x: 0, y: 0, w: LOGICAL_W, h: 150 },
    { ramp: STONE, tone: 0.24, z: 0.72 },
    { w: 24, h: 11, seed: 11 },
  );
  paintSky(p);
  yield;
  paintWindow(p);
  yield;
  paintLoft(p);
  paintOrgan(p);
  yield;
  // 창 아래 나무 징두리벽.
  p.rect(0, 131, LOGICAL_W, 20, { ramp: WOOD, tone: 0.2, z: 0.6 }, (x, y, o) => {
    const inX = x % 30;
    const frame = inX < 4 || y < 135 || y > 146;
    o.tone = frame ? 0.08 : -0.06;
    if (inX === 4 || y === 135) o.tone = -0.18;
    if (inX === 29 || y === 146) o.tone = 0.16;
  });
  p.ledge(0, 129, LOGICAL_W, 3, { ramp: WOOD, tone: 0.42, z: 0.58 });
  column(p, 110, 14, 150, 8, { ramp: STONE, tone: 0.34, z: 0.55 });
  column(p, 370, 14, 150, 8, { ramp: STONE, tone: 0.34, z: 0.55 });
  yield;
  // 널이 소실점으로 모이는 마루.
  ground(
    p,
    { top: 150, vanish: 84, tile: 27, near: 0.11 },
    { ramp: WOOD, tone: 0.24, z: 0.56 },
    ({ x, y, u, v, scale }, o) => {
      const lane = Math.floor(u);
      const cell = Math.log(1 + v * 3) * 3.2 + hash2(lane, 1, 42) * 3;
      const plank = Math.floor(cell);
      o.ny = -0.75;
      o.tone = (hash2(lane, plank, 42) - 0.5) * 0.15;
      if ((u - lane) * scale < 1) o.tone -= 0.15;
      else if ((cell - plank) * 9 < 0.55) o.tone -= 0.13;
      o.tone += (blotch(x, y * 3, 40, 42) - 0.5) * 0.12;
    },
  );
  for (let x = 0; x < LOGICAL_W; x += 1) {
    for (let y = 150; y < 155; y += 1) p.shade(x, y, -0.04 * (155 - y));
  }
  paintCandelabra(p, 56);
  paintCandelabra(p, 446);
  // 무대 앞턱.
  p.ledge(0, 209, LOGICAL_W, 5, { ramp: WOOD, tone: 0.52, z: 0.3 });
  p.rect(0, 214, LOGICAL_W, 24, { ramp: WOOD, tone: 0.14, z: 0.32 }, (x, y, o) => {
    const inX = wrap(x - 240, 48);
    if (inX < 3) o.tone = 0.1;
    else if (inX === 3 || y === 217) o.tone = -0.12;
    else if (inX === 47 || y === 233) o.tone = 0.1;
    else o.tone = hash2(Math.floor(x / 48), Math.floor(y / 6), 8) * 0.06 - 0.03;
  });
  for (const x of FOOTLIGHTS) {
    p.ball(x, 210, 5, 4, { ramp: BRASS, tone: 0.2, z: 0.28 });
    p.rect(x - 3, 207, 7, 2, { ramp: SKY, tone: 1, z: 0.28, unlit: true });
  }
  p.rect(0, 238, LOGICAL_W, LOGICAL_H - 238, { ramp: INK, tone: 0.12, z: 0.3 });
  trapezoid(p, [222, 258, 238], [210, 270, 270], { ramp: VELVET, tone: 0.3, z: 0.3 }, (x, y, o) => {
    o.ny = -0.4;
    o.tone = Math.abs(x - 240) > 15 + (y - 238) * 0.36 ? 0.3 : -((y - 238) / 32) * 0.12;
  });
}
