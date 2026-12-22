// 전광판 테두리와 연단, 책상, 눈앞의 전선.
import type { Ink, Plate } from "../../raster/plate";
import { LOGICAL_W } from "../../raster/surface";
import { microphone, paintBoard, trapezoid } from "../kit";
import type { ScreenStyle } from "../venue";
import { AMBER_GLOW, CYAN_GLOW, PINK_GLOW, STEEL } from "./palette";

export function paintSign(p: Plate, screen: ScreenStyle): void {
  paintBoard(p, screen, { ramp: STEEL, tone: 0.18, z: 0.46 });
  p.rect(screen.x - 7, 23, 154, 1, { ramp: CYAN_GLOW, tone: 0.66, z: 0.44, unlit: true });
  p.rect(screen.x - 7, 92, 154, 1, { ramp: PINK_GLOW, tone: 0.6, z: 0.44, unlit: true });
}

export function paintPodium(p: Plate): void {
  const steel: Ink = { ramp: STEEL, tone: 0.2, z: 0.4 };
  trapezoid(p, [114, 142, 164], [118, 138, 192], steel, (x, y, o) => {
    o.nx = x < 119 ? -0.6 : x > 136 ? 0.6 : 0;
    if ((y - 164) % 9 === 0) o.tone = -0.12;
  });
  p.rect(127, 168, 2, 20, { ramp: AMBER_GLOW, tone: 0.66, z: 0.38, unlit: true });
  p.ledge(109, 160, 38, 4, { ...steel, tone: 0.42, z: 0.38 });
  p.rect(110, 164, 36, 1, { ramp: PINK_GLOW, tone: 0.6, z: 0.37, unlit: true });
  p.ledge(113, 191, 30, 4, { ...steel, tone: 0.24, z: 0.38 });
  microphone(p, { ...steel, tone: 0.4 }, { ramp: CYAN_GLOW, tone: 0.6, z: 0.36, unlit: true });
}

export function paintDesk(p: Plate): void {
  const steel: Ink = { ramp: STEEL, tone: 0.17, z: 0.4 };
  p.rect(250, 167, 176, 24, steel, (x, y, o) => {
    const inX = (x - 250) % 44;
    o.tone = inX === 0 ? -0.14 : inX === 1 ? 0.12 : 0;
    if (inX > 7 && inX < 37 && y > 172 && y < 185) o.tone = (y - 172) % 3 === 0 ? -0.12 : 0.03;
  });
  p.ledge(246, 162, 184, 5, { ...steel, tone: 0.42, z: 0.38 });
  p.rect(248, 167, 180, 1, { ramp: CYAN_GLOW, tone: 0.62, z: 0.37, unlit: true });
  p.ledge(248, 190, 180, 4, { ...steel, tone: 0.22, z: 0.38 });
}

export function paintFront(p: Plate): void {
  const ink: Ink = { ramp: STEEL, tone: 0.04, z: 0.2, unlit: true };
  for (const [y0, sag, tone] of [
    [4, 14, 0.04],
    [9, 20, 0.12],
    [1, 7, 0.08],
  ]) {
    for (let x = 0; x < LOGICAL_W; x += 1) {
      const n = (x - 250) / 250;
      p.put(x, y0 + (1 - n * n) * sag, { ...ink, tone });
    }
  }
  p.rect(0, 0, 9, 212, ink, (x, y, o) => {
    o.tone = x > 7 ? 0.24 : y % 40 < 3 ? 0.12 : 0;
  });
  p.rect(471, 0, 9, 212, ink, (x, y, o) => {
    o.tone = x < 473 ? 0.24 : y % 40 < 3 ? 0.12 : 0;
  });
}
