// 국숫집과 오른쪽 상점.

import { vine } from "../../raster/flora";
import { stoneWall } from "../../raster/masonry";
import { blotch, type Ink, type Plate } from "../../raster/plate";
import { trapezoid } from "../kit";
import { AMBER_GLOW, CONCRETE, CYAN_GLOW, LEAF, PINK_GLOW, RUST, STEEL } from "./palette";

/** 왼쪽 국숫집과 오른쪽 상점. 불빛이 골목으로 새어 나온다. */
export function paintShops(p: Plate): void {
  const wall: Ink = { ramp: CONCRETE, tone: 0.16, z: 0.64 };
  stoneWall(p, { x: 0, y: 40, w: 84, h: 112 }, wall, { w: 13, h: 6, seed: 4, joints: 0.46 });
  stoneWall(p, { x: 396, y: 26, w: 84, h: 126 }, wall, { w: 13, h: 6, seed: 9, joints: 0.46 });
  p.ledge(0, 37, 88, 4, { ...wall, tone: 0.3, z: 0.6 });
  p.ledge(392, 23, 88, 4, { ...wall, tone: 0.3, z: 0.6 });

  // 국숫집: 환한 안쪽과 발.
  p.rect(6, 112, 70, 40, { ramp: AMBER_GLOW, tone: 0.42, z: 0.7, unlit: true }, (x, y, o) => {
    o.tone = (y - 112) * -0.007 + (blotch(x, y, 12, 3) - 0.5) * 0.24;
  });
  const dark: Ink = { ramp: RUST, tone: 0.06, z: 0.66, unlit: true };
  for (const [x, h] of [
    [14, 5],
    [22, 8],
    [29, 4],
    [48, 7],
    [55, 5],
    [64, 9],
  ]) {
    p.rect(x, 134 - h, 5, h, { ...dark, tone: 0.3 });
  }
  p.rect(6, 134, 70, 18, dark);
  p.ledge(4, 133, 74, 3, { ramp: RUST, tone: 0.42, z: 0.6 });
  for (let i = 0; i < 5; i += 1) {
    p.rect(8 + i * 14, 112, 12, 11, { ramp: RUST, tone: 0.3, z: 0.62 }, (x, y, o) => {
      o.nx = Math.sin((x + i) * 1.1) * 0.5;
      o.skip = y > 120 && (x + i) % 5 === 0;
    });
  }
  trapezoid(p, [0, 82, 102], [0, 88, 112], { ramp: RUST, tone: 0.12, z: 0.56 }, (x, _y, o) => {
    o.ny = -0.5;
    o.tone = Math.floor(x / 7) % 2 ? 0.12 : -0.06;
  });
  // 간판: 김 나는 그릇.
  const pink: Ink = { ramp: PINK_GLOW, tone: 0.72, z: 0.5, unlit: true };
  p.rect(14, 52, 54, 42, { ramp: CONCRETE, tone: 0.02, z: 0.54 });
  for (let a = 0; a <= 40; a += 1) {
    const r = (a / 40) * Math.PI;
    p.put(41 + Math.cos(r) * 17, 74 + Math.sin(r) * 14, pink);
    p.put(41 + Math.cos(r) * 16, 74 + Math.sin(r) * 13, { ...pink, tone: 0.4 });
  }
  p.rect(21, 72, 41, 2, pink);
  for (const x of [32, 41, 50]) {
    for (let y = 56; y < 69; y += 1) {
      p.put(x + Math.round(Math.sin(y * 0.6) * 1.6), y, {
        ramp: CYAN_GLOW,
        tone: 0.66,
        z: 0.5,
        unlit: true,
      });
    }
  }
  p.line({ x: 50, y: 72 }, { x: 64, y: 54 }, { ramp: AMBER_GLOW, tone: 0.66, z: 0.5, unlit: true });

  // 오른쪽: 세로 간판, 실외기, 배관, 창.
  p.rect(404, 36, 17, 62, { ramp: CONCRETE, tone: 0, z: 0.52 });
  const cyan: Ink = { ramp: CYAN_GLOW, tone: 0.66, z: 0.5, unlit: true };
  p.rect(404, 36, 17, 62, cyan, (x, y, o) => {
    const edge = x === 405 || x === 419 || y === 37 || y === 96;
    const row = Math.floor((y - 40) / 13);
    const gx = x - 408;
    const gy = (y - 40) % 13;
    const on =
      gx >= 0 &&
      gx < 9 &&
      gy < 9 &&
      (gy === 0 ||
        gx === (row % 2 ? 0 : 8) ||
        (gy === 4 + (row % 3) && gx > 1) ||
        (gx === 4 && gy > 3));
    o.skip = !edge && !on;
    if (!edge) o.tone = 0.1;
  });
  for (const [x, y] of [
    [434, 54],
    [434, 84],
  ]) {
    p.rect(x, y, 30, 18, { ramp: AMBER_GLOW, tone: 0.3, z: 0.62, unlit: true }, (px, py, o) => {
      o.tone = (px - x) % 15 === 0 || py === y + 8 ? -0.5 : (blotch(px, py, 9, x) - 0.5) * 0.3;
    });
    p.ledge(x - 2, y + 18, 34, 3, { ...wall, tone: 0.34, z: 0.58 });
  }
  p.rect(438, 114, 26, 18, { ramp: STEEL, tone: 0.24, z: 0.54 }, (x, y, o) => {
    const r = Math.hypot(x - 447, y - 123);
    o.tone = r < 7 ? (Math.floor(r) % 2 ? -0.18 : -0.04) : (y - 114) % 3 === 0 ? -0.08 : 0.04;
  });
  for (const [x, y0, y1] of [
    [472, 26, 150],
    [428, 98, 150],
  ]) {
    p.tube({ x, y: y0 }, { x, y: y1 }, 2.2, 2.2, { ramp: RUST, tone: 0.2, z: 0.5 });
    for (let y = y0 + 12; y < y1; y += 28)
      p.ledge(x - 3, y, 7, 3, { ramp: RUST, tone: 0.3, z: 0.49 });
  }
  for (const [x, y, length] of [
    [4, 41, 26],
    [78, 41, 40],
    [398, 27, 34],
    [476, 27, 52],
  ]) {
    vine(p, x, y, length, { ramp: LEAF, tone: 0.3, z: 0.52 }, x);
  }
}
