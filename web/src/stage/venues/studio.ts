// 해 질 녘 바다가 보이는 유리 온실.
import { broadLeaf, bush, palmFrond, tuft, vine } from "../raster/flora";
import { stoneWall } from "../raster/masonry";
import { blotch, type Ink, type Plate } from "../raster/plate";
import { hash2, LOGICAL_H, LOGICAL_W, makeRamp, type RGB } from "../raster/surface";
import { paintBoard } from "./props";
import { seatCrowd, type Venue, wrap } from "./venue";

const SKY = makeRamp(["#7d6f8c", "#a87f8e", "#cf9480", "#e8b07c", "#f6cd8b", "#fde6ae", "#fff6d8"]);
const SEA = makeRamp(["#23405a", "#2f5a6e", "#467a82", "#739a90", "#b3b893", "#f0d79a", "#fff2c6"]);
const IRON = makeRamp([
  "#0a1418",
  "#12232a",
  "#1d3840",
  "#33565a",
  "#5d7f78",
  "#9db093",
  "#e4deb0",
]);
const LEAF = makeRamp([
  "#081a1c",
  "#0e2f2b",
  "#17493a",
  "#2a6b43",
  "#54914a",
  "#94b856",
  "#dbe085",
]);
const BRICK = makeRamp([
  "#1d1218",
  "#352027",
  "#553330",
  "#7c4a38",
  "#a56843",
  "#cf9156",
  "#f3c584",
]);
const TILE = makeRamp([
  "#1b151d",
  "#33262b",
  "#553c36",
  "#7d5742",
  "#a87a52",
  "#d3a669",
  "#f8d995",
]);
const WOOD = makeRamp([
  "#170f14",
  "#2f1c1c",
  "#4f2f26",
  "#764a32",
  "#a16c42",
  "#ce985b",
  "#f4c987",
]);
const CLAY = makeRamp(["#24120f", "#4a241b", "#7a3c28", "#ab5b37", "#d3834e", "#f1b27a"]);
const SUN: RGB = [255, 206, 130];

const HORIZON = 104;
const SILL = 132;
const RIBS = [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8] as const;
const SUN_X = 96;

const pane = (x: number) => wrap(x - 18, 37);

/** 유리 지붕과 벽의 살이 바닥에 비스듬한 줄무늬를 만든다. */
function sunGate(x: number, y: number, z: number): number {
  if (z > 0.8 || y > 238) return 0;
  if (z > 0.341 && z < 0.44) return 0.45;
  const lane = x - (y - SILL) * 0.95;
  const shade = wrap(lane, 37) < 6 || wrap(y + x * 0.12, 27) < 2.5;
  const cloud = blotch(lane, y, 70, 6) > 0.32;
  return shade ? 0.14 : cloud ? 1 : 0.5;
}

function paintView(p: Plate): void {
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

function paintGlasshouse(p: Plate): void {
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

/** 화분에 심은 파초: 줄기와 넓은 잎. */
function banana(p: Plate, x: number, y: number, size: number, seed: number): void {
  const stem: Ink = { ramp: LEAF, tone: 0.2, z: 0.44 };
  const leaf: Ink = { ramp: LEAF, tone: 0.24, z: 0.42 };
  p.tube({ x, y }, { x: x + 1, y: y - size * 0.62 }, 2.6, 1.6, stem, (_x, py, o) => {
    if (py % 9 === 0) o.tone = -0.14;
  });
  const top = { x: x + 1, y: y - size * 0.6 };
  broadLeaf(
    p,
    top,
    { x: x - size * 0.62, y: y - size * 0.5 },
    size * 0.22,
    size * 0.1,
    { ...leaf, tone: 0.13 },
    seed,
  );
  broadLeaf(
    p,
    top,
    { x: x + size * 0.66, y: y - size * 0.42 },
    size * 0.24,
    size * 0.1,
    { ...leaf, tone: 0.17 },
    seed + 1,
  );
  broadLeaf(
    p,
    top,
    { x: x - size * 0.4, y: y - size * 1.06 },
    size * 0.04,
    size * 0.1,
    leaf,
    seed + 2,
  );
  broadLeaf(
    p,
    top,
    { x: x + size * 0.42, y: y - size * 1.02 },
    size * 0.08,
    size * 0.11,
    leaf,
    seed + 3,
  );
}

function pot(p: Plate, x: number, y: number, r: number, h: number): void {
  const clay: Ink = { ramp: CLAY, tone: 0.24, z: 0.42 };
  p.tube({ x, y: y - h }, { x, y }, r, r * 0.76, clay);
  p.ledge(Math.round(x - r - 1), Math.round(y - h - 1), Math.round(r * 2 + 3), 3, {
    ...clay,
    tone: 0.34,
    z: 0.41,
  });
}

function hangingFern(p: Plate, x: number, seed: number): void {
  const cord: Ink = { ramp: IRON, tone: 0.24, z: 0.46 };
  p.line({ x, y: 0 }, { x: x - 6, y: 24 }, cord);
  p.line({ x, y: 0 }, { x: x + 6, y: 24 }, cord);
  p.ball(x, 27, 8, 6, { ramp: CLAY, tone: 0.16, z: 0.45 });
  // 바구니 둘레로 넘쳐 늘어진 잎.
  for (let i = 0; i < 15; i += 1) {
    const f = i / 14 - 0.5;
    const reach = 15 + hash2(i, 1, seed) * 11;
    const tip = { x: x + f * 40, y: 25 + reach * (1.1 - Math.abs(f) * 0.9) };
    const lift = 5 + Math.abs(f) * 16;
    let from = { x: x + f * 12, y: 23 };
    for (let k = 1; k <= 6; k += 1) {
      const t = k / 6;
      const to = {
        x: x + f * 12 + (tip.x - x - f * 12) * t,
        y: 23 + (tip.y - 23) * t * t - lift * 4 * t * (1 - t) * 0.6,
      };
      const ink: Ink = { ramp: LEAF, tone: 0.34 - t * 0.2 + (i % 3) * 0.05, z: 0.44 };
      p.line(from, to, ink, k < 5 ? 2 : 1, -0.3);
      from = to;
    }
  }
}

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
  castRig: {
    ambient: () => 0.21,
    sky: 0.1,
    key: { dir: [-0.62, -0.46, 0.62], power: 0.46, color: [255, 196, 120] },
    lamps: [],
    haze: { color: [0, 0, 0], amount: () => 0 },
  },
  spot: { x: 92, color: [255, 226, 160] },
  screen: {
    x: 170,
    y: 30,
    w: 140,
    h: 56,
    accent: "#ffe2a0",
    background: [16, 32, 38],
    wave: [
      [104, 160, 128],
      [240, 184, 104],
      [180, 190, 120],
    ],
  },
  audience: seatCrowd({
    aisle: [218, 262],
    rows: [
      {
        y: 230,
        from: 22,
        gap: 35,
        count: 14,
        base: [15, 27, 31],
        rim: [214, 142, 84],
        seat: [28, 42, 42],
      },
      {
        y: 249,
        from: 8,
        gap: 39,
        count: 13,
        base: [8, 15, 19],
        rim: [104, 78, 58],
        seat: [14, 24, 27],
      },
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
    {
      plane: "back",
      root: "top",
      x: 112,
      y: 62,
      w: 46,
      h: 62,
      amp: 2,
      phase: 0.2,
      paint: (p) => hangingFern(p, 23, 3),
    },
    {
      plane: "back",
      root: "top",
      x: 334,
      y: 62,
      w: 46,
      h: 62,
      amp: 2,
      phase: 2.1,
      paint: (p) => hangingFern(p, 23, 8),
    },
    {
      plane: "prop",
      root: "bottom",
      x: 0,
      y: 70,
      w: 112,
      h: 124,
      amp: 3,
      phase: 1.1,
      paint: (p) => {
        banana(p, 40, 110, 78, 4);
        banana(p, 64, 114, 52, 17);
      },
    },
    {
      plane: "prop",
      root: "bottom",
      x: 404,
      y: 88,
      w: 76,
      h: 104,
      amp: 3,
      phase: 3,
      paint: (p) => banana(p, 50, 93, 62, 31),
    },
    {
      plane: "front",
      root: "top",
      x: 0,
      y: 0,
      w: 70,
      h: 86,
      amp: 2,
      phase: 0.8,
      paint(p) {
        const ink: Ink = { ramp: LEAF, tone: -0.12, z: 0.2 };
        palmFrond(p, { x: -8, y: 10 }, { x: 58, y: 44 }, 26, 20, ink, 2);
        palmFrond(p, { x: -10, y: 22 }, { x: 32, y: 74 }, 16, 16, { ...ink, tone: -0.18 }, 5);
      },
    },
    {
      plane: "front",
      root: "top",
      x: 414,
      y: 0,
      w: 66,
      h: 80,
      amp: 2,
      phase: 2.6,
      paint(p) {
        const ink: Ink = { ramp: LEAF, tone: -0.12, z: 0.2 };
        palmFrond(p, { x: 74, y: 8 }, { x: 10, y: 38 }, 24, 19, ink, 12);
        palmFrond(p, { x: 74, y: 20 }, { x: 36, y: 68 }, 14, 15, { ...ink, tone: -0.18 }, 15);
      },
    },
  ],

  paintSet(p) {
    paintView(p);
    paintGlasshouse(p);
    stoneWall(
      p,
      { x: 0, y: SILL, w: LOGICAL_W, h: 22 },
      { ramp: BRICK, tone: 0.24, z: 0.62 },
      { w: 14, h: 6, seed: 5, joints: 0.7 },
    );
    p.ledge(0, SILL - 3, LOGICAL_W, 4, { ramp: BRICK, tone: 0.5, z: 0.58 });
    // 원근이 있는 모자이크 타일 바닥.
    for (let y = 153; y < 211; y += 1) {
      const v = (y - 153) / 58;
      const spread = (y - 96) / 115;
      const depth = Math.log(1 + v * 2.4) * 5.2;
      const ink: Ink = { ramp: TILE, tone: 0.17, z: 0.58 - v * 0.12 };
      for (let x = 0; x < LOGICAL_W; x += 1) {
        const u = (x - 240) / spread / 32 + 100;
        const id = hash2(Math.floor(u), Math.floor(depth), 14);
        const joint =
          (u - Math.floor(u)) * 32 * spread < 1 || (depth - Math.floor(depth)) * 9 < 0.8;
        p.put(x, y, ink, joint ? -0.14 : (id - 0.5) * 0.17, 0, -0.75);
      }
    }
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
  },

  paintBoard(p) {
    paintBoard(p, this.screen, { ramp: IRON, tone: 0.2, z: 0.46 });
  },

  paintPodium(p) {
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
    p.line({ x: 136, y: 160 }, { x: 133, y: 153 }, { ramp: IRON, tone: 0.4, z: 0.37 });
    p.rect(131, 151, 3, 3, { ramp: IRON, tone: 0.1, z: 0.36 });
  },

  paintDesk(p) {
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
  },

  paintFront(p) {
    const dark: Ink = { ramp: IRON, tone: -0.1, z: 0.2, unlit: true };
    tuft(p, 8, 272, 34, { ...dark, tone: 0.1 }, 3);
    tuft(p, 474, 272, 36, { ...dark, tone: 0.1 }, 6);
  },

  live(brush, plane, t, density) {
    if (plane === "back") {
      const beat = Math.floor(t * 3);
      for (let i = 0; i < 26; i += 1) {
        const y = HORIZON + 1 + Math.floor(hash2(i, 1, 70) * 24);
        const reach = 7 + (y - HORIZON) * 0.9;
        const x = Math.round(SUN_X + (hash2(i, beat + i, 71) - 0.5) * 2 * reach);
        if (pane(x) > 2) brush.fillRect(x, y, 2 + (i % 3), 1, [255, 246, 214]);
      }
      const boat = Math.round(wrap(t * 1.4 + 40, 560)) - 40;
      if (pane(boat) > 1) {
        brush.fillRect(boat - 5, 109, 11, 2, [92, 58, 66]);
        for (let i = 0; i < 8; i += 1)
          brush.fillRect(boat, 108 - i, 6 - Math.ceil(i * 0.7), 1, [255, 236, 200]);
      }
      for (let i = 0; i < 3; i += 1) {
        const x = Math.round(wrap(t * 7 + i * 13, 620)) - 60;
        const y = 74 + i * 4 + Math.round(Math.sin(t * 0.7 + i) * 3);
        const up = Math.floor(t * 4 + i) % 3 === 0 ? 1 : 0;
        brush.fillRect(x - 2, y - up, 2, 1, [104, 78, 96]);
        brush.setPx(x, y, [104, 78, 96]);
        brush.fillRect(x + 1, y - up, 2, 1, [104, 78, 96]);
      }
      return;
    }
    if (plane === "prop") {
      // 수반을 오가는 잉어.
      for (let i = 0; i < 6; i += 1) {
        const speed = 5 + hash2(i, 2, 77) * 5;
        const way = i % 2 ? 1 : -1;
        const x = Math.round(wrap(hash2(i, 1, 77) * 560 + way * t * speed, 540)) - 30;
        const y = 218 + Math.round(hash2(i, 3, 77) * 11 + Math.sin(t * 0.8 + i) * 1.4);
        const body: RGB = i % 3 === 0 ? [240, 226, 196] : [228, 112, 58];
        const tail = Math.floor(t * 4 + i) % 2;
        brush.fillRect(x - 4, y, 8, 2, body);
        brush.fillRect(x - 3, y - 1, 5, 1, body);
        brush.fillRect(x - way * 6 - 1, y + tail, 2, 1, body);
        brush.fillRect(x - 1, y, 3, 1, i % 3 === 0 ? [222, 98, 52] : [250, 226, 190]);
      }
      return;
    }
    for (let i = 0; i < 26 * density; i += 1) {
      const x = wrap(hash2(i, 1, 93) * LOGICAL_W + t * (2 + (i % 4)), LOGICAL_W);
      const y = 70 + wrap(hash2(i, 2, 93) * 130 + Math.sin(t * 0.5 + i) * 6, 130);
      if (Math.sin(t * 0.8 + i * 2.1) > 0) brush.setPx(x, y, [255, 238, 184], 200);
    }
  },
};
