// 비 내리는 밤, 고가 철길 아래 골목 토론장.
import type { Plate } from "../../raster/plate";
import { castLight, hangScreen, seatCrowd } from "../kit";
import type { Venue } from "../venue";
import { paintSet } from "./backdrop";
import { paintDesk, paintFront, paintPodium, paintSign } from "./furniture";
import { live } from "./live";
import { AMBER, AMBER_GLOW, CYAN, PINK, RUST, STEEL } from "./palette";

const LANTERNS = [
  { x: 18, y: 118 },
  { x: 40, y: 122 },
  { x: 62, y: 118 },
] as const;

export const NEON: Venue = {
  id: "cyber_neon",
  rig: {
    ambient: (z) => 0.09 + z * 0.06,
    sky: 0.09,
    key: { dir: [0.2, -0.66, 0.6], power: 0.1, color: [130, 120, 220] },
    lamps: [
      { x: 40, y: 78, radius: 96, power: 0.62, color: PINK },
      { x: 40, y: 134, radius: 104, power: 0.46, color: AMBER },
      { x: 412, y: 68, radius: 118, power: 0.62, color: CYAN },
      { x: 240, y: 92, radius: 150, power: 0.5, color: [120, 200, 240], reach: 0.8 },
      { x: 318, y: 206, radius: 120, power: 0.34, color: PINK },
      { x: 128, y: 150, radius: 74, power: 0.36, color: AMBER },
    ],
    haze: { color: [84, 58, 122], amount: (z) => Math.max(0, z - 0.5) * 0.5 },
  },
  castRig: castLight(0.2, { dir: [-0.7, -0.4, 0.56], power: 0.36, color: [255, 150, 130] }, [
    { x: 400, y: 20, radius: 720, power: 0.34, color: CYAN },
  ]),
  spot: { x: 126, color: [255, 196, 170] },
  screen: hangScreen({
    accent: "#7cf0ea",
    background: [12, 16, 38],
    wave: "#40bed2 #e85496 #9678dc",
  }),
  audience: seatCrowd({
    aisle: [214, 266],
    rows: [
      { y: 229, from: 26, gap: 34, count: 14, colors: "#0f0f20 #c44c8a #181830" },
      { y: 249, from: 10, gap: 38, count: 13, colors: "#080914 #307088 #0d0e1e" },
    ],
  }),
  shafts: [
    {
      top: [
        { x: 104, y: 119 },
        { x: 122, y: 119 },
      ],
      slide: { x: 14, y: 82 },
      color: [255, 196, 140],
      strength: 0.24,
    },
    {
      top: [
        { x: 330, y: 117 },
        { x: 348, y: 117 },
      ],
      slide: { x: -10, y: 84 },
      color: [130, 210, 255],
      strength: 0.2,
    },
  ],
  halos: [
    { x: 41, y: 74, radius: 34, color: PINK, flicker: true },
    { x: 412, y: 66, radius: 40, color: CYAN },
    { x: 94, y: 30, radius: 34, color: [190, 130, 190] },
    ...LANTERNS.map(({ x, y }) => ({ x, y, radius: 14, color: AMBER })),
  ],
  swayers: LANTERNS.map(({ x, y }, i) => ({
    plane: "back" as const,
    root: "top" as const,
    x: x - 6,
    y: y - 8,
    w: 13,
    h: 17,
    amp: 1,
    phase: i * 1.3,
    paint(p: Plate) {
      p.rect(6, 0, 1, 4, { ramp: STEEL, tone: 0.2, z: 0.5, unlit: true });
      p.ball(6, 9, 5, 5.4, { ramp: AMBER_GLOW, tone: 0.6, z: 0.5, unlit: true }, (px, _y, o) => {
        o.tone = Math.abs(px - 6) > 3 ? -0.2 : 0.08;
      });
      p.rect(4, 3, 5, 1, { ramp: RUST, tone: 0.3, z: 0.5, unlit: true });
      p.rect(4, 15, 5, 1, { ramp: RUST, tone: 0.3, z: 0.5, unlit: true });
    },
  })),
  paintSet,
  paintBoard: (p) => paintSign(p, NEON.screen),
  paintPodium,
  paintDesk,
  paintFront,
  live,
};
