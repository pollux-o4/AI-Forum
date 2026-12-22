// 연단과 책상, 눈앞의 장막.

import { drape } from "../../raster/masonry";
import { blotch, type Ink, type Plate } from "../../raster/plate";
import { LOGICAL_W, wrap } from "../../raster/surface";
import { microphone, trapezoid } from "../kit";
import { BRASS, INK, VELVET, WOOD } from "./palette";

export function paintPodium(p: Plate): void {
  const wood: Ink = { ramp: WOOD, tone: 0.24, z: 0.4 };
  trapezoid(p, [113, 143, 164], [116, 140, 192], wood, (x, y, o) => {
    const inset = x > 119 && x < 137 && y > 169 && y < 188;
    o.nx = x < 118 ? -0.6 : x > 138 ? 0.6 : 0;
    o.tone = inset ? -0.1 : 0.03;
    if (y === 169 || x === 119) o.tone = -0.2;
    if (y === 188 || x === 137) o.tone = 0.16;
  });
  const brass: Ink = { ramp: BRASS, tone: 0.34, z: 0.38 };
  p.ball(128, 178, 5, 5, brass);
  p.ball(128, 178, 3, 3, { ...brass, tone: 0.12 });
  p.ledge(109, 160, 38, 4, { ...wood, tone: 0.44, z: 0.37 });
  p.ledge(112, 191, 32, 4, { ...wood, tone: 0.3, z: 0.38 });
  microphone(p, { ...brass, tone: 0.2 }, { ramp: INK, tone: 0.8, z: 0.36 });
}

export function paintDesk(p: Plate): void {
  const wood: Ink = { ramp: WOOD, tone: 0.22, z: 0.38 };
  p.rect(250, 167, 176, 24, wood, (x, y, o) => {
    const inX = (x - 250) % 44;
    const inset = inX > 5 && inX < 39 && y > 171 && y < 186;
    o.tone = inset ? -0.08 : 0.04;
    if (inset && (y === 172 || inX === 6)) o.tone = -0.2;
    if (inset && (y === 185 || inX === 38)) o.tone = 0.14;
    if (inX < 2) o.nx = -0.5;
    if (inX > 42) o.nx = 0.5;
    o.tone += (blotch(x * 0.5, y * 2, 14, 21) - 0.5) * 0.08;
  });
  for (let i = 0; i < 4; i += 1) {
    const x = 272 + i * 44;
    p.ball(x, 179, 3, 3, { ramp: BRASS, tone: 0.26, z: 0.37 });
  }
  p.ledge(246, 162, 184, 5, { ...wood, tone: 0.46, z: 0.35 });
  p.ledge(247, 190, 182, 4, { ...wood, tone: 0.28, z: 0.36 });
}

export function paintFront(p: Plate): void {
  const velvet: Ink = { ramp: VELVET, tone: 0.1, z: 0.2 };
  const folds = { gather: 0.56, pinch: 0.62, folds: 5 };
  drape(p, { x: 0, y: 0, w: 50, h: 212 }, velvet, { ...folds, side: "left", seed: 2 });
  drape(p, { x: 430, y: 0, w: 50, h: 212 }, velvet, { ...folds, side: "right", seed: 6 });
  const rope: Ink = { ramp: BRASS, tone: 0.3, z: 0.18 };
  for (const [x0, x1, tassel] of [
    [0, 20, 16],
    [479, 459, 463],
  ]) {
    p.line({ x: x0, y: 112 }, { x: x1, y: 119 }, rope, 3, -0.4);
    p.tube({ x: tassel, y: 122 }, { x: tassel, y: 134 }, 1.5, 3, rope);
  }
  // 위쪽 물결 장막.
  p.rect(0, 0, LOGICAL_W, 20, { ...velvet, tone: 0.06, z: 0.16 }, (x, y, o) => {
    const at = wrap(x, 60) / 60;
    const hem = 7 + Math.sin(at * Math.PI) * 10;
    o.skip = y > hem;
    o.nx = Math.cos(at * Math.PI * 8) * 0.6;
    o.tone = y > hem - 2 ? 0.34 : Math.sin(at * Math.PI * 8) * 0.06;
  });
}
