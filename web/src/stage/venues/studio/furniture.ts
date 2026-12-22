// 연단과 책상, 눈앞의 풀.

import { tuft, vine } from "../../raster/flora";
import type { Ink, Plate } from "../../raster/plate";
import { hash2 } from "../../raster/surface";
import { microphone } from "../kit";
import { CLAY, IRON, LEAF, WOOD } from "./palette";

export function paintPodium(p: Plate): void {
  const wood: Ink = { ramp: WOOD, tone: 0.26, z: 0.4 };
  p.rect(114, 164, 28, 28, wood, (x, _y, o) => {
    const slat = (x - 114) % 5;
    o.tone = slat === 0 ? -0.2 : slat === 1 ? 0.12 : 0;
    o.nx = x < 118 ? -0.5 : x > 137 ? 0.5 : 0;
  });
  p.ledge(109, 160, 38, 4, { ...wood, tone: 0.48, z: 0.38 });
  p.ledge(111, 191, 34, 4, { ramp: IRON, tone: 0.2, z: 0.38 });
  tuft(p, 128, 188, 11, { ramp: LEAF, tone: 0.3, z: 0.37 }, 9);
  p.ledge(118, 186, 21, 6, { ramp: CLAY, tone: 0.34, z: 0.36 });
  microphone(p, { ramp: IRON, tone: 0.4, z: 0.37 }, { ramp: IRON, tone: 0.1, z: 0.36 });
}

export function paintDesk(p: Plate): void {
  const wood: Ink = { ramp: WOOD, tone: 0.24, z: 0.4 };
  p.rect(252, 167, 172, 23, wood, (x, y, o) => {
    const slat = (x - 252) % 6;
    const plank = hash2(Math.floor((x - 252) / 6), 2, 5);
    o.tone = slat === 0 ? -0.2 : slat === 1 ? 0.1 : (plank - 0.5) * 0.14;
    if (y === 167) o.tone -= 0.16;
  });
  p.ledge(246, 162, 184, 5, { ...wood, tone: 0.5, z: 0.38 });
  p.ledge(250, 190, 176, 4, { ramp: IRON, tone: 0.18, z: 0.38 });
  for (const x of [258, 338, 418]) p.rect(x - 1, 167, 4, 24, { ramp: IRON, tone: 0.24, z: 0.37 });
  vine(p, 266, 165, 14, { ramp: LEAF, tone: 0.3, z: 0.36 }, 4);
  vine(p, 270, 165, 9, { ramp: LEAF, tone: 0.34, z: 0.36 }, 7);
  vine(p, 410, 165, 17, { ramp: LEAF, tone: 0.3, z: 0.36 }, 12);
}

export function paintFront(p: Plate): void {
  const dark: Ink = { ramp: IRON, tone: -0.1, z: 0.2, unlit: true };
  tuft(p, 8, 272, 34, { ...dark, tone: 0.1 }, 3);
  tuft(p, 474, 272, 36, { ...dark, tone: 0.1 }, 6);
}
