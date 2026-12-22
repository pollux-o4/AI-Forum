// 비 내리는 밤, 고가 철길 아래 골목 토론장.
import { vine } from "../raster/flora";
import { stoneWall } from "../raster/masonry";
import { blotch, type Ink, type Plate } from "../raster/plate";
import { hash2, LOGICAL_H, LOGICAL_W, makeRamp, type RGB } from "../raster/surface";
import { paintBoard } from "./props";
import { seatCrowd, type Venue, wrap } from "./venue";

const NIGHT = makeRamp([
  "#100f24",
  "#1b1838",
  "#2b2350",
  "#44316c",
  "#6b4488",
  "#9a5c98",
  "#cf82a0",
]);
const TOWER = makeRamp([
  "#0f1026",
  "#191a38",
  "#26284e",
  "#393a66",
  "#565582",
  "#7c78a2",
  "#b0a6c4",
]);
const CONCRETE = makeRamp([
  "#0b0c18",
  "#161829",
  "#25283f",
  "#3a3e59",
  "#596078",
  "#87899a",
  "#c3bcc0",
]);
const STEEL = makeRamp([
  "#080a14",
  "#131927",
  "#20293c",
  "#344156",
  "#546478",
  "#8494a0",
  "#c8d2d0",
]);
const WET = makeRamp(["#080914", "#11142a", "#1c2142", "#2f3360", "#514a82", "#8a6ba2", "#d8a4c0"]);
const RUST = makeRamp([
  "#140b14",
  "#2c1620",
  "#4e2630",
  "#7c3f3a",
  "#ac6446",
  "#dc9a5e",
  "#ffd594",
]);
const LEAF = makeRamp(["#08131c", "#0d2429", "#153a38", "#23584a", "#3f805c", "#76b07a"]);
const PINK_GLOW = makeRamp(["#7a1f5c", "#d63a86", "#ff6fae", "#ffd2e6"]);
const CYAN_GLOW = makeRamp(["#12506e", "#1fa0b8", "#5fe0e0", "#dcfff6"]);
const AMBER_GLOW = makeRamp(["#7a3a1e", "#d9803a", "#ffc068", "#fff0c4"]);
/** 젖은 바닥에 비친 네온. 어두운 끝이 바닥색으로 녹아든다. */
const PINK_WET = makeRamp(["#2a2150", "#4c2a68", "#80357c", "#b84690", "#f07ab0"]);
const CYAN_WET = makeRamp(["#1e2550", "#233e6a", "#2a6484", "#3c929c", "#7ed0c8"]);
const AMBER_WET = makeRamp(["#2c2348", "#54304e", "#8c4a4c", "#c87850", "#f4b874"]);
const PINK: RGB = [255, 84, 160];
const CYAN: RGB = [64, 214, 226];
const AMBER: RGB = [255, 176, 92];

const BRIDGE = 98;
/** 양쪽 건물 사이로 트인 폭. */
const ALLEY = { x0: 84, x1: 396 } as const;
const LANTERNS = [
  { x: 18, y: 118 },
  { x: 40, y: 122 },
  { x: 62, y: 118 },
] as const;

function paintCity(p: Plate): void {
  const sky: Ink = { ramp: NIGHT, tone: 0, z: 1, unlit: true };
  p.rect(0, 0, LOGICAL_W, 152, sky, (x, y, o) => {
    const glow = Math.max(0, 1 - Math.hypot((x - 300) / 240, (y - 118) / 96));
    const cloud = blotch(x * 0.6, y * 2.6, 34, 5);
    o.tone = 0.1 + (y / 152) * 0.34 + glow * 0.46 + (cloud > 0.62 ? 0.1 : 0);
  });
  p.ball(94, 30, 15, 15, { ...sky, tone: 0.78 }, (x, y, o) => {
    o.tone = blotch(x, y, 7, 2) > 0.56 ? -0.13 : 0;
  });
  for (const { step, base, reach, tone, z, seed } of [
    { step: 27, base: 34, reach: 44, tone: 0.52, z: 0.95, seed: 3 },
    { step: 35, base: 52, reach: 44, tone: 0.3, z: 0.93, seed: 7 },
    { step: 47, base: 74, reach: 40, tone: 0.06, z: 0.91, seed: 13 },
  ]) {
    for (let i = -1; i * step < LOGICAL_W; i += 1) {
      const x = i * step + Math.floor(hash2(i, 1, seed) * 8);
      const w = Math.floor(step * (0.66 + hash2(i, 2, seed) * 0.3));
      const top = Math.floor(base + hash2(i, 3, seed) * reach);
      const lights = hash2(i, 5, seed) > 0.5 ? AMBER_GLOW : CYAN_GLOW;
      p.rect(x, top, w, 152 - top, { ramp: TOWER, tone, z, unlit: true }, (px, py, o) => {
        o.tone = px - x < 2 ? 0.12 : px - x > w - 3 ? -0.08 : (py - top) * 0.0018;
      });
      if (hash2(i, 4, seed) > 0.45) {
        p.rect(x + 4, top - 5, w - 9, 5, { ramp: TOWER, tone: tone - 0.03, z, unlit: true });
        p.rect(x + (w >> 1), top - 15, 1, 10, { ramp: TOWER, tone: tone + 0.05, z, unlit: true });
        p.put(x + (w >> 1), top - 16, { ramp: PINK_GLOW, tone: 0.7, z, unlit: true });
      }
      for (let wy = top + 5; wy < 150; wy += 5) {
        // 불 켜진 창은 층마다 뭉쳐 있다.
        const floor = hash2(i, wy, seed + 1);
        for (let wx = x + 4; wx < x + w - 4; wx += 4) {
          if (hash2(wx >> 3, wy, seed) * 0.6 + floor * 0.4 < 0.64) continue;
          p.rect(wx, wy, 2, 2, {
            ramp: lights,
            tone: 0.24 + floor * 0.42 - (z - 0.9) * 3,
            z,
            unlit: true,
          });
        }
      }
    }
  }
}

/** 고가 철길: 리벳 박힌 보와 십자 버팀대. */
function paintBridge(p: Plate): void {
  const steel: Ink = { ramp: STEEL, tone: 0.14, z: 0.66 };
  p.ledge(0, BRIDGE, LOGICAL_W, 4, { ...steel, tone: 0.26 });
  p.rect(0, BRIDGE + 4, LOGICAL_W, 12, steel, (x, y, o) => {
    const at = wrap(x, 24);
    if (at < 2) o.tone = 0.12;
    else if (at === 2) o.tone = -0.14;
    else if (y === BRIDGE + 7 && at % 5 === 0) o.tone = 0.16;
  });
  p.ledge(0, BRIDGE + 16, LOGICAL_W, 3, { ...steel, tone: 0.2 });
  for (const x of [112, 368]) {
    p.rect(x - 7, BRIDGE + 19, 14, 34, { ...steel, z: 0.58 }, (px, py, o) => {
      const inX = px - x + 7;
      o.nx = inX < 3 ? -0.7 : inX > 10 ? 0.7 : 0;
      const cross = Math.abs(((py - BRIDGE - 19) % 17) - inX * 1.2) < 1.6;
      o.tone = cross ? 0.14 : inX > 2 && inX < 11 ? -0.1 : 0.04;
    });
    p.ledge(x - 10, 149, 20, 4, { ...steel, tone: 0.22, z: 0.56 });
  }
}

/** 왼쪽 국숫집과 오른쪽 상점. 불빛이 골목으로 새어 나온다. */
function paintShops(p: Plate): void {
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
  p.poly(
    [
      { x: 0, y: 102 },
      { x: 82, y: 102 },
      { x: 88, y: 112 },
      { x: 0, y: 112 },
    ],
    { ramp: RUST, tone: 0.12, z: 0.56 },
    (x, _y, o) => {
      o.ny = -0.5;
      o.tone = Math.floor(x / 7) % 2 ? 0.12 : -0.06;
    },
  );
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
  castRig: {
    ambient: () => 0.2,
    sky: 0.1,
    key: { dir: [-0.7, -0.4, 0.56], power: 0.36, color: [255, 150, 130] },
    lamps: [{ x: 400, y: 20, radius: 720, power: 0.34, color: CYAN }],
    haze: { color: [0, 0, 0], amount: () => 0 },
  },
  spot: { x: 126, color: [255, 196, 170] },
  screen: {
    x: 170,
    y: 30,
    w: 140,
    h: 56,
    accent: "#7cf0ea",
    background: [12, 16, 38],
    wave: [
      [64, 190, 210],
      [232, 84, 150],
      [150, 120, 220],
    ],
  },
  audience: seatCrowd({
    aisle: [214, 266],
    rows: [
      {
        y: 229,
        from: 26,
        gap: 34,
        count: 14,
        base: [15, 15, 32],
        rim: [196, 76, 138],
        seat: [24, 24, 48],
      },
      {
        y: 249,
        from: 10,
        gap: 38,
        count: 13,
        base: [8, 9, 20],
        rim: [48, 112, 136],
        seat: [13, 14, 30],
      },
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

  paintSet(p) {
    paintCity(p);
    // 골목 끝 난간과 담.
    stoneWall(
      p,
      { x: 84, y: 126, w: 312, h: 26 },
      { ramp: CONCRETE, tone: 0.12, z: 0.7 },
      { w: 22, h: 9, seed: 6, joints: 0.5 },
    );
    p.ledge(84, 123, 312, 4, { ramp: CONCRETE, tone: 0.32, z: 0.68 });
    paintBridge(p);
    paintShops(p);
    // 젖은 아스팔트: 줄눈 사이 웅덩이에 네온이 세로로 번진다.
    for (let y = 152; y < 211; y += 1) {
      const v = (y - 152) / 59;
      const spread = (y - 92) / 119;
      const depth = Math.log(1 + v * 2.6) * 4.4;
      const ink: Ink = { ramp: WET, tone: 0.1, z: 0.6 - v * 0.14 };
      for (let x = 0; x < LOGICAL_W; x += 1) {
        const u = (x - 240) / spread / 46 + 100;
        const lane = Math.floor(depth);
        const shift = lane % 2 ? 0.5 : 0;
        const joint = wrap(u + shift, 1) * 46 * spread < 1 || (depth - lane) * 11 < 0.9;
        const puddle = blotch(x * 0.55, y * 2.3, 26, 17) > 0.52;
        const tone =
          joint && !puddle
            ? -0.1
            : puddle
              ? 0.05
              : (hash2(Math.floor(u + shift), lane, 5) - 0.5) * 0.08;
        p.put(x, y, ink, tone, 0, puddle ? -0.95 : -0.6);
      }
    }
    // 네온은 젖은 바닥에 세로 줄로 길게 번지고, 아래로 갈수록 끊어진다.
    const streak = (cx: number, half: number, ramp: Ink["ramp"], y1: number, seed: number) => {
      for (let x = cx - half; x <= cx + half; x += 1) {
        const lane = hash2(x >> 1, 1, seed);
        const edge = 1 - Math.abs(x - cx) / half;
        const end = 154 + (y1 - 154) * Math.min(1, lane * 0.7 + edge * 0.6);
        for (let y = 154; y < end; y += 1) {
          const v = (y - 154) / (y1 - 154);
          if (hash2(x >> 3, y >> 1, seed) < v * 0.75 || lane < 0.3) continue;
          p.put(x, y, { ramp, tone: 0.24 + 0.6 * edge * lane - v * 0.5, z: 0.5, unlit: true });
        }
      }
    };
    streak(41, 24, PINK_WET, 204, 3);
    streak(62, 12, AMBER_WET, 190, 4);
    streak(412, 12, CYAN_WET, 206, 5);
    streak(448, 15, AMBER_WET, 186, 6);
    streak(240, 58, CYAN_WET, 178, 7);
    for (const x of [113, 339]) {
      p.rect(x - 9, 114, 18, 3, { ramp: STEEL, tone: 0.2, z: 0.5 });
      p.rect(x - 7, 117, 14, 2, { ramp: AMBER_GLOW, tone: 0.95, z: 0.5, unlit: true });
    }
    // 앞턱: 콘크리트 단과 네온 띠.
    p.ledge(0, 209, LOGICAL_W, 4, { ramp: CONCRETE, tone: 0.4, z: 0.42 });
    p.rect(
      0,
      213,
      LOGICAL_W,
      2,
      { ramp: PINK_GLOW, tone: 0.62, z: 0.4, unlit: true },
      (x, _y, o) => {
        o.tone = x % 60 < 3 ? -0.62 : 0;
      },
    );
    p.rect(0, 215, LOGICAL_W, 23, { ramp: CONCRETE, tone: 0.1, z: 0.42 }, (x, y, o) => {
      const inX = wrap(x, 60);
      o.tone = inX === 0 ? -0.14 : inX === 1 ? 0.1 : 0.16 - (y - 215) * 0.012;
      if (y > 228 && (x + y) % 16 < 8) o.tone += 0.07;
    });
    p.rect(0, 238, LOGICAL_W, LOGICAL_H - 238, { ramp: WET, tone: 0, z: 0.4 });
  },

  paintBoard(p) {
    paintBoard(p, this.screen, { ramp: STEEL, tone: 0.18, z: 0.46 });
    p.rect(this.screen.x - 7, 23, 154, 1, { ramp: CYAN_GLOW, tone: 0.66, z: 0.44, unlit: true });
    p.rect(this.screen.x - 7, 92, 154, 1, { ramp: PINK_GLOW, tone: 0.6, z: 0.44, unlit: true });
  },

  paintPodium(p) {
    const steel: Ink = { ramp: STEEL, tone: 0.2, z: 0.4 };
    p.poly(
      [
        { x: 114, y: 164 },
        { x: 142, y: 164 },
        { x: 138, y: 192 },
        { x: 118, y: 192 },
      ],
      steel,
      (x, y, o) => {
        o.nx = x < 119 ? -0.6 : x > 136 ? 0.6 : 0;
        if ((y - 164) % 9 === 0) o.tone = -0.12;
      },
    );
    p.rect(127, 168, 2, 20, { ramp: AMBER_GLOW, tone: 0.66, z: 0.38, unlit: true });
    p.ledge(109, 160, 38, 4, { ...steel, tone: 0.42, z: 0.38 });
    p.rect(110, 164, 36, 1, { ramp: PINK_GLOW, tone: 0.6, z: 0.37, unlit: true });
    p.ledge(113, 191, 30, 4, { ...steel, tone: 0.24, z: 0.38 });
    p.line({ x: 136, y: 160 }, { x: 133, y: 153 }, { ...steel, tone: 0.4 });
    p.rect(131, 151, 3, 3, { ramp: CYAN_GLOW, tone: 0.6, z: 0.36, unlit: true });
  },

  paintDesk(p) {
    const steel: Ink = { ramp: STEEL, tone: 0.17, z: 0.4 };
    p.rect(250, 167, 176, 24, steel, (x, y, o) => {
      const inX = (x - 250) % 44;
      o.tone = inX === 0 ? -0.14 : inX === 1 ? 0.12 : 0;
      if (inX > 7 && inX < 37 && y > 172 && y < 185) o.tone = (y - 172) % 3 === 0 ? -0.12 : 0.03;
    });
    p.ledge(246, 162, 184, 5, { ...steel, tone: 0.42, z: 0.38 });
    p.rect(248, 167, 180, 1, { ramp: CYAN_GLOW, tone: 0.62, z: 0.37, unlit: true });
    p.ledge(248, 190, 180, 4, { ...steel, tone: 0.22, z: 0.38 });
  },

  paintFront(p) {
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
  },

  live(brush, plane, t, density) {
    if (plane === "back") {
      // 고가 위를 지나는 전철.
      const x = Math.round(wrap(t * 74, 1300)) - 420;
      // 양쪽 건물 뒤로 지나가도록 가려지는 만큼 잘라 그린다.
      const box = (bx: number, y: number, w: number, h: number, c: RGB) => {
        const from = Math.max(bx, ALLEY.x0);
        const to = Math.min(bx + w, ALLEY.x1);
        if (to > from) brush.fillRect(from, y, to - from, h, c);
      };
      for (let car = 0; car < 4; car += 1) {
        const cx = x + car * 98;
        box(cx, 74, 95, 22, [28, 30, 56]);
        box(cx, 74, 95, 2, [82, 84, 124]);
        box(cx, 91, 95, 2, [214, 74, 132]);
        for (let i = 0; i < 6; i += 1) {
          box(cx + 5 + i * 15, 79, 11, 8, [255, 214, 138]);
          box(cx + 5 + i * 15, 85, 11, 2, [220, 142, 86]);
          if ((i + car) % 3 !== 0) box(cx + 9 + i * 15, 82, 3, 5, [70, 44, 66]);
        }
      }
      return;
    }
    if (plane === "prop") {
      // 국숫집에서 오르는 김.
      for (let i = 0; i < 9; i += 1) {
        const age = wrap(t * 0.35 + i / 9, 1);
        const px = Math.round(44 + Math.sin(i * 2 + age * 5) * 5 + age * 12);
        const size = 2 + Math.floor(age * 5);
        brush.fillRect(
          px,
          Math.round(128 - age * 34),
          size,
          Math.max(2, size - 1),
          [210, 180, 200],
          70 * (1 - age),
        );
      }
      return;
    }
    for (let i = 0; i < 70 * density; i += 1) {
      const near = i % 4 === 0;
      const fall = (near ? 300 : 220) * t;
      const y = wrap(hash2(i, 2, 97) * 240 + fall, 236) - 8;
      const x = wrap(hash2(i, 1, 97) * 520 - y * 0.22, 500) - 10;
      const h = near ? 7 : 4;
      brush.fillRect(x, y, 1, h, near ? [178, 196, 232] : [112, 118, 172], near ? 130 : 110);
      brush.fillRect(
        x - 1,
        y + h,
        1,
        h - 2,
        near ? [178, 196, 232] : [112, 118, 172],
        near ? 130 : 110,
      );
    }
    for (let i = 0; i < 16 * density; i += 1) {
      const beat = Math.floor(t * 6 + i * 0.7);
      const x = Math.floor(hash2(i, beat, 98) * LOGICAL_W);
      const y = 160 + Math.floor(hash2(i, beat, 99) * 48);
      brush.fillRect(x - 1, y, 3, 1, [150, 150, 206], 170);
    }
  },
};
