// 노을 볕이 아치창으로 쏟아지는 오래된 극장.
import type { Ink } from "../../raster/plate";
import type { RGB } from "../../raster/surface";
import { castLight, hangScreen, paintBoard, seatCrowd, sway } from "../kit";
import type { Venue } from "../venue";
import { FOOTLIGHTS, paintSet } from "./backdrop";
import { sunGate } from "./daylight";
import { paintDesk, paintFront, paintPodium } from "./furniture";
import { live } from "./live";
import { BRASS, INK, SKY, SUN, WARM } from "./palette";

export const HALL: Venue = {
  id: "hd2d_hall",
  rig: {
    ambient: (z) => 0.09 + z * 0.08,
    sky: 0.07,
    key: { dir: [-0.5, -0.62, 0.6], power: 0.34, color: SUN, gate: sunGate },
    lamps: [
      { x: 56, y: 134, radius: 82, power: 0.5, color: WARM },
      { x: 446, y: 134, radius: 82, power: 0.5, color: WARM },
      { x: 240, y: 104, radius: 170, power: 0.2, color: [255, 150, 100], reach: 0.7 },
      ...FOOTLIGHTS.map((x) => ({ x, y: 207, radius: 30, power: 0.36, color: WARM })),
    ],
    haze: { color: [196, 120, 84], amount: (z) => Math.max(0, z - 0.52) * 0.42 },
  },
  castRig: castLight(0.17, { dir: [-0.62, -0.5, 0.6], power: 0.5, color: [255, 184, 104] }),
  spot: { x: 118, color: [255, 214, 140] },
  screen: hangScreen({
    accent: "#ffd27a",
    background: [26, 17, 24],
    wave: "#c47a48 #f0b25a #e29652",
  }),
  audience: seatCrowd({
    aisle: [214, 266],
    rows: [
      { y: 228, from: 28, gap: 33, count: 14, colors: "#180e14 #c4703e #301119" },
      { y: 248, from: 12, gap: 38, count: 13, colors: "#0c080d #603628 #180a11" },
    ],
  }),
  shafts: [0, 1, 2, 3].map((i) => ({
    top: [
      { x: 150 + i * 47, y: 26 + Math.abs(i - 1.5) * 8 },
      { x: 180 + i * 47, y: 22 + Math.abs(i - 1) * 8 },
    ] as const,
    slide: { x: 112, y: 176 },
    color: [255, 196, 118],
    strength: [0.2, 0.26, 0.2, 0.24][i],
  })),
  halos: [
    { x: 56, y: 139, radius: 22, color: [255, 170, 84], flicker: true },
    { x: 446, y: 139, radius: 22, color: [255, 170, 84], flicker: true },
    ...FOOTLIGHTS.map((x) => ({ x, y: 207, radius: 9, color: [255, 184, 96] as RGB })),
  ],
  swayers: [
    sway("back", "top", [116, 0, 22, 62], 1, 0.4, (p) => {
      const brass: Ink = { ramp: BRASS, tone: 0.24, z: 0.5 };
      p.line({ x: 11, y: 0 }, { x: 11, y: 40 }, { ramp: INK, tone: 0.6, z: 0.5 });
      p.ball(11, 48, 6, 7, { ramp: SKY, tone: 0.95, z: 0.5, unlit: true });
      p.ledge(5, 41, 13, 2, brass);
      p.ledge(7, 54, 9, 2, brass);
      for (const x of [5, 11, 17]) p.line({ x, y: 42 }, { x, y: 55 }, brass);
    }),
  ],
  paintSet,
  paintBoard: (p) => paintBoard(p, HALL.screen, { ramp: BRASS, tone: 0.2, z: 0.46 }),
  paintPodium,
  paintDesk,
  paintFront,
  live,
};
