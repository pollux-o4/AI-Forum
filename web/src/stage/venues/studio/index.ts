// 해 질 녘 바다가 보이는 유리 온실.
import { palmFrond } from "../../raster/flora";
import type { Ink } from "../../raster/plate";
import { castLight, hangScreen, paintBoard, seatCrowd, sway } from "../kit";
import type { Venue } from "../venue";
import { paintSet } from "./backdrop";
import { paintDesk, paintFront, paintPodium } from "./furniture";
import { SUN_X, sunGate } from "./layout";
import { live } from "./live";
import { IRON, LEAF, SUN } from "./palette";
import { banana, hangingFern } from "./plants";

export const STUDIO: Venue = {
  id: "twilight_studio",
  rig: {
    ambient: (z) => 0.08 + z * 0.09,
    sky: 0.08,
    key: { dir: [-0.62, -0.52, 0.58], power: 0.32, color: SUN, gate: sunGate },
    lamps: [
      { x: 30, y: 116, radius: 150, power: 0.34, color: [255, 170, 100], reach: 0.72 },
      { x: 240, y: 110, radius: 200, power: 0.14, color: [255, 190, 140], reach: 0.6 },
    ],
    haze: { color: [240, 186, 138], amount: (z) => Math.max(0, z - 0.5) * 0.5 },
  },
  castRig: castLight(0.21, { dir: [-0.62, -0.46, 0.62], power: 0.46, color: [255, 196, 120] }),
  spot: { x: 92, color: [255, 226, 160] },
  screen: hangScreen({
    accent: "#ffe2a0",
    background: [16, 32, 38],
    wave: "#68a080 #f0b868 #b4be78",
  }),
  audience: seatCrowd({
    aisle: [218, 262],
    rows: [
      { y: 230, from: 22, gap: 35, count: 14, colors: "#0f1b1f #d68e54 #1c2a2a" },
      { y: 249, from: 8, gap: 39, count: 13, colors: "#080f13 #684e3a #0e181b" },
    ],
  }),
  shafts: [0, 1, 2, 3, 4].map((i) => ({
    top: [
      { x: 22 + i * 74, y: 62 },
      { x: 46 + i * 74 + (i % 2) * 10, y: 62 },
    ] as const,
    slide: { x: 124, y: 140 },
    color: [255, 218, 150],
    strength: [0.3, 0.22, 0.26, 0.16, 0.18][i],
  })),
  halos: [{ x: SUN_X, y: 80, radius: 54, color: [255, 220, 150] }],
  swayers: [
    sway("back", "top", [112, 62, 46, 62], 2, 0.2, (p) => hangingFern(p, 23, 3)),
    sway("back", "top", [334, 62, 46, 62], 2, 2.1, (p) => hangingFern(p, 23, 8)),
    sway("prop", "bottom", [0, 70, 112, 124], 3, 1.1, (p) => {
      banana(p, 40, 110, 78, 4);
      banana(p, 64, 114, 52, 17);
    }),
    sway("prop", "bottom", [404, 88, 76, 104], 3, 3, (p) => banana(p, 50, 93, 62, 31)),
    sway("front", "top", [0, 0, 70, 86], 2, 0.8, (p) => {
      const ink: Ink = { ramp: LEAF, tone: -0.12, z: 0.2 };
      palmFrond(p, { x: -8, y: 10 }, { x: 58, y: 44 }, 26, 20, ink, 2);
      palmFrond(p, { x: -10, y: 22 }, { x: 32, y: 74 }, 16, 16, { ...ink, tone: -0.18 }, 5);
    }),
    sway("front", "top", [414, 0, 66, 80], 2, 2.6, (p) => {
      const ink: Ink = { ramp: LEAF, tone: -0.12, z: 0.2 };
      palmFrond(p, { x: 74, y: 8 }, { x: 10, y: 38 }, 24, 19, ink, 12);
      palmFrond(p, { x: 74, y: 20 }, { x: 36, y: 68 }, 14, 15, { ...ink, tone: -0.18 }, 15);
    }),
  ],
  paintSet,
  paintBoard: (p) => paintBoard(p, STUDIO.screen, { ramp: IRON, tone: 0.2, z: 0.46 }),
  paintPodium,
  paintDesk,
  paintFront,
  live,
};
