// 바닥과 화단, 수반까지 움직이지 않는 배경.
import { bush, tuft, vine } from "../../raster/flora";
import { ground, stoneWall } from "../../raster/masonry";
import type { Plate } from "../../raster/plate";
import { hash2, LOGICAL_H, LOGICAL_W } from "../../raster/surface";
import { paintGlasshouse, paintView } from "./glasshouse";
import { pane, SILL } from "./layout";
import { BRICK, CLAY, IRON, LEAF, SEA, TILE } from "./palette";
import { pot } from "./plants";

export function* paintSet(p: Plate): Generator<void, void> {
  paintView(p);
  yield;
  paintGlasshouse(p);
  yield;
  stoneWall(
    p,
    { x: 0, y: SILL, w: LOGICAL_W, h: 22 },
    { ramp: BRICK, tone: 0.24, z: 0.62 },
    { w: 14, h: 6, seed: 5, joints: 0.7 },
  );
  p.ledge(0, SILL - 3, LOGICAL_W, 4, { ramp: BRICK, tone: 0.5, z: 0.58 });
  yield;
  // 원근이 있는 모자이크 타일 바닥.
  ground(
    p,
    { top: 153, vanish: 96, tile: 32, near: 0.12 },
    { ramp: TILE, tone: 0.17, z: 0.58 },
    ({ u, v, scale }, o) => {
      const depth = Math.log(1 + v * 2.4) * 5.2;
      const lane = Math.floor(u);
      const row = Math.floor(depth);
      const joint = (u - lane) * scale < 1 || (depth - row) * 9 < 0.8;
      o.ny = -0.75;
      o.tone = joint ? -0.14 : (hash2(lane, row, 14) - 0.5) * 0.17;
    },
  );
  // 벽을 따라 심은 화단.
  const beds: [number, number, number, number][] = [
    [12, 150, 20, 12],
    [118, 151, 13, 8],
    [150, 150, 17, 11],
    [196, 151, 15, 9],
    [236, 151, 18, 8],
    [290, 150, 16, 11],
    [330, 151, 18, 9],
    [372, 150, 16, 12],
    [470, 150, 20, 14],
  ];
  beds.forEach(([x, y, rx, ry], i) => {
    bush(p, x, y, rx, ry, { ramp: LEAF, tone: 0.16 + (i % 3) * 0.05, z: 0.54 }, i + 20);
    tuft(p, x + 9, y + 4, 10 + (i % 3) * 3, { ramp: LEAF, tone: 0.26, z: 0.52 }, i + 40);
  });
  for (let i = 0; i < 26; i += 1) {
    const [x, y, rx, ry] = beds[i % beds.length];
    const at = { x: x + (hash2(i, 1, 6) - 0.5) * rx * 1.6, y: y - hash2(i, 2, 6) * ry };
    p.rect(Math.round(at.x), Math.round(at.y), 2, 2, { ramp: CLAY, tone: 0.72, z: 0.5 });
  }
  for (const [x, length] of [
    [8, 34],
    [58, 22],
    [74, 40],
    [100, 26],
    [160, 18],
    [322, 24],
    [382, 36],
    [398, 20],
    [440, 30],
    [466, 44],
  ]) {
    vine(p, x, 66, length, { ramp: LEAF, tone: 0.26, z: 0.56 }, x);
  }
  pot(p, 40, 194, 10, 14);
  pot(p, 64, 195, 8, 11);
  pot(p, 454, 194, 9, 13);
  // 무대 앞턱은 물이 찬 긴 수반.
  p.ledge(0, 209, LOGICAL_W, 5, { ramp: BRICK, tone: 0.5, z: 0.45 });
  p.rect(0, 214, LOGICAL_W, 20, { ramp: SEA, tone: -0.02, z: 0.34 }, (x, y, o) => {
    const stripe = hash2(Math.floor(x / 9), y, 31);
    const mirror = pane(x + (y - 214) * 0.8) > 6 ? 0.12 : -0.02;
    o.tone = mirror * (1 - (y - 214) / 26) + (stripe > 0.82 ? 0.1 : 0);
  });
  p.ledge(0, 234, LOGICAL_W, 5, { ramp: BRICK, tone: 0.34, z: 0.3 });
  p.rect(0, 239, LOGICAL_W, LOGICAL_H - 239, { ramp: IRON, tone: -0.1, z: 0.3 });
  for (let i = 0; i < 22; i += 1) {
    const x = Math.round(hash2(i, 1, 61) * LOGICAL_W);
    const y = 217 + Math.round(hash2(i, 2, 61) * 13);
    p.ball(x, y, 4 + (i % 3), 1.6, { ramp: LEAF, tone: 0.24, z: 0.33 });
    if (i % 6 === 0) p.rect(x, y - 2, 3, 2, { ramp: CLAY, tone: 0.9, z: 0.32 });
  }
}
