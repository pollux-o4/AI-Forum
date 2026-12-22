// 노을 볕이 아치창으로 쏟아지는 오래된 극장.
import { column, drape, insideArch, plankFloor, stoneWall } from "../raster/masonry";
import { blotch, type Ink, type Plate } from "../raster/plate";
import { hash2, LOGICAL_H, LOGICAL_W, makeRamp, type RGB } from "../raster/surface";
import { paintBoard } from "./props";
import { seatCrowd, type Venue, wrap } from "./venue";

const STONE = makeRamp([
  "#150e18",
  "#281b28",
  "#402c36",
  "#5f4242",
  "#82604c",
  "#ad855c",
  "#dcb67c",
]);
const WOOD = makeRamp([
  "#140b10",
  "#29171b",
  "#472a24",
  "#6b402c",
  "#925b38",
  "#c0854e",
  "#eebd7e",
]);
const VELVET = makeRamp([
  "#16060f",
  "#2c0b19",
  "#4c1424",
  "#75202c",
  "#a13a35",
  "#cb6645",
  "#eea26c",
]);
const BRASS = makeRamp([
  "#1d130f",
  "#3f2a17",
  "#6f4a20",
  "#a5742f",
  "#d8a648",
  "#f7d67c",
  "#fff2bd",
]);
const SKY = makeRamp(["#a8644e", "#c67f54", "#dfa062", "#f0bf78", "#fadb99", "#fff0c4"]);
const INK = makeRamp(["#0a070d", "#140d15", "#21151c", "#34211f"]);

const WINDOW = { cx: 240, top: 8, r: 116, foot: 126 } as const;
const SPRING = WINDOW.top + WINDOW.r;
const FLAMES = [
  { x: 48, y: 142 },
  { x: 56, y: 136 },
  { x: 64, y: 142 },
  { x: 438, y: 142 },
  { x: 446, y: 136 },
  { x: 454, y: 142 },
] as const;
const FOOTLIGHTS = [58, 119, 180, 300, 361, 422] as const;
const WARM: RGB = [255, 176, 88];
const SUN: RGB = [255, 190, 96];

/** 아치창 유리의 창살 자리인지. 창과 바닥에 비친 그림자가 같은 규칙을 쓴다. */
function onMullion(x: number, y: number): boolean {
  const dx = x - WINDOW.cx;
  if (y >= SPRING - 34) return wrap(dx + 14, 29) < 2 || wrap(y - 10, 26) < 1.5;
  const angle = Math.atan2(SPRING - 34 - y, dx);
  const radius = Math.hypot(dx, SPRING - 34 - y);
  return Math.abs(Math.sin(angle * 5)) * radius < 5 || Math.abs(radius - 52) < 1.2;
}

/** 창에서 들어온 볕이 표면의 어디에 떨어지는지. */
function sunGate(x: number, y: number, z: number): number {
  if (z > 0.8) return 0;
  // 앞에 놓인 가구의 앞면은 빛을 비스듬히만 받는다.
  if (y >= 150 && z > 0.341 && z < 0.44) return 0.32;
  if (y >= 150 && y < 211 && z < 0.7) {
    const v = (y - 150) / 60;
    const u = (x - 262 - v * 46) / (0.95 + v * 0.5) + WINDOW.cx;
    if (Math.abs(u - WINDOW.cx) > 104) return 0.04;
    return wrap(u - WINDOW.cx + 14, 29) < 4 || wrap(v * 100, 33) < 4 ? 0.12 : 1;
  }
  const lane = y - (x - 350) * 0.62;
  if (x > 352 && lane > 28 && lane < 112) return wrap(lane, 21) < 4 ? 0.15 : 0.85;
  return 0.1;
}

function paintSky(p: Plate): void {
  const ink: Ink = { ramp: SKY, tone: 0, z: 1, unlit: true };
  p.rect(WINDOW.cx - WINDOW.r, WINDOW.top, WINDOW.r * 2, WINDOW.foot, ink, (x, y, o) => {
    o.skip = !insideArch(x, y, WINDOW.cx, WINDOW.top, WINDOW.r, WINDOW.foot);
    const glow = 1 - Math.hypot((x - 176) / 190, (y - 62) / 120);
    const cloud = blotch(x, y * 3.2, 30, 3) > 0.58 ? 0.12 : 0;
    o.tone = 0.36 + glow * 0.62 + cloud;
  });
  // 먼 도시. 멀수록 하늘색에 가깝다.
  const layers: { tone: number; base: number; seed: number; step: number }[] = [
    { tone: 0.34, base: 96, seed: 5, step: 13 },
    { tone: 0.12, base: 110, seed: 9, step: 17 },
  ];
  for (const { tone, base, seed, step } of layers) {
    for (let x = 124; x < 356; x += 1) {
      const id = Math.floor(x / step);
      const inner = (x % step) / step - 0.5;
      let top = base - hash2(id, 1, seed) * 20;
      if (hash2(id, 2, seed) > 0.62) top -= 15 * Math.sqrt(Math.max(0, 1 - (inner * 2) ** 2));
      if (hash2(id, 3, seed) > 0.72 && Math.abs(inner) < 0.09) top -= 22;
      p.rect(
        x,
        Math.round(top),
        1,
        WINDOW.foot - Math.round(top),
        { ...ink, tone },
        (px, py, o) => {
          o.skip = !insideArch(px, py, WINDOW.cx, WINDOW.top, WINDOW.r, WINDOW.foot);
          // 거리의 먼지가 아래쪽부터 볕을 머금는다.
          o.tone = Math.max(0, (py - 104) / 60);
          if (tone < 0.2 && py > top + 4 && px % 4 === 1 && py % 5 === 0) {
            if (hash2(px, py, seed) > 0.78) o.tone = 0.6;
          }
        },
      );
    }
  }
}

function paintWindow(p: Plate): void {
  const iron: Ink = { ramp: INK, tone: 0.72, z: 0.9, unlit: true };
  const stone: Ink = { ramp: STONE, tone: 0.2, z: 0.68 };
  for (let y = 0; y < 150; y += 1) {
    for (let x = 100; x < 380; x += 1) {
      const inside = insideArch(x, y, WINDOW.cx, WINDOW.top, WINDOW.r, WINDOW.foot);
      if (inside) {
        if (onMullion(x, y)) p.put(x, y, iron);
        continue;
      }
      if (!insideArch(x, y, WINDOW.cx, WINDOW.top - 9, WINDOW.r + 9, WINDOW.foot + 6)) continue;
      // 아치돌: 중심을 향해 쐐기처럼 놓인다.
      const angle = Math.atan2(y - SPRING, x - WINDOW.cx);
      const joint = y < SPRING ? wrap(angle * 11, 1) < 0.09 : wrap(y, 13) < 1;
      const edge = insideArch(x, y, WINDOW.cx, WINDOW.top - 2, WINDOW.r + 2, WINDOW.foot + 1);
      const tone = (hash2(Math.floor(angle * 11), 2, 3) - 0.5) * 0.12;
      p.put(x, y, stone, joint ? -0.16 : tone + (edge ? 0.26 : 0.08), -Math.cos(angle) * 0.4, 0.2);
    }
  }
  p.ledge(WINDOW.cx - WINDOW.r - 8, WINDOW.foot, (WINDOW.r + 8) * 2, 5, {
    ...stone,
    tone: 0.42,
    z: 0.64,
  });
}

function paintOrgan(p: Plate): void {
  const pipes: Ink = { ramp: BRASS, tone: 0.06, z: 0.6 };
  for (let i = 0; i < 6; i += 1) {
    const x = 391 + i * 9;
    const top = 26 + Math.abs(i - 2.5) * 9;
    p.tube({ x, y: top }, { x, y: 122 }, 3.6, 3.6, pipes);
    p.rect(x - 2, 104, 5, 6, { ramp: INK, tone: 0.2, z: 0.6 });
    p.ledge(x - 4, Math.round(top), 9, 2, { ...pipes, tone: 0.2 });
  }
  p.ledge(384, 120, 64, 6, { ramp: WOOD, tone: 0.2, z: 0.57 });
}

function paintLoft(p: Plate): void {
  const dark: Ink = {
    ramp: makeRamp(["#1b1426", "#2a1e36", "#3c2a47", "#573a55"]),
    tone: 0.42,
    z: 0.86,
  };
  for (let y = 24; y < 86; y += 1) {
    for (let x = 34; x < 98; x += 1) {
      if (insideArch(x, y, 66, 26, 30, 86)) p.put(x, y, dark, (blotch(x, y, 20, 4) - 0.5) * 0.4);
    }
  }
  p.rect(58, 46, 6, 24, { ramp: SKY, tone: 0.2, z: 0.85, unlit: true });
  p.rect(68, 46, 6, 24, { ramp: SKY, tone: 0.32, z: 0.85, unlit: true });
  p.ledge(24, 84, 80, 5, { ramp: WOOD, tone: 0.3, z: 0.6 });
  p.ledge(24, 70, 80, 2, { ramp: BRASS, tone: 0.22, z: 0.58 });
  for (let x = 28; x < 104; x += 7) p.rect(x, 72, 2, 12, { ramp: BRASS, tone: 0.16, z: 0.59 });
  for (const x of [34, 92]) {
    p.poly(
      [
        { x, y: 89 },
        { x: x + 7, y: 89 },
        { x, y: 101 },
      ],
      { ramp: WOOD, tone: 0.12, z: 0.61 },
    );
  }
}

function paintCandelabra(p: Plate, x: number): void {
  const brass: Ink = { ramp: BRASS, tone: 0.16, z: 0.42 };
  p.tube({ x, y: 142 }, { x, y: 196 }, 1.2, 1.6, brass);
  p.ball(x, 160, 2.6, 2.2, brass);
  p.ball(x, 178, 2.2, 1.8, brass);
  p.ledge(x - 6, 196, 13, 3, brass);
  p.line({ x: x - 8, y: 149 }, { x: x + 8, y: 149 }, brass, 2, -0.6);
  for (const dx of [-8, 0, 8]) {
    const y = dx === 0 ? 139 : 145;
    p.rect(x + dx - 1, y, 3, dx === 0 ? 4 : 5, { ramp: SKY, tone: 0.75, z: 0.42, unlit: true });
    p.ledge(x + dx - 2, y + 5, 5, 1, brass);
  }
}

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
  castRig: {
    ambient: () => 0.17,
    sky: 0.1,
    key: { dir: [-0.62, -0.5, 0.6], power: 0.5, color: [255, 184, 104] },
    lamps: [],
    haze: { color: [0, 0, 0], amount: () => 0 },
  },
  spot: { x: 118, color: [255, 214, 140] },
  screen: {
    x: 170,
    y: 30,
    w: 140,
    h: 56,
    accent: "#ffd27a",
    background: [26, 17, 24],
    wave: [
      [196, 122, 72],
      [240, 178, 90],
      [226, 150, 82],
    ],
  },
  audience: seatCrowd({
    aisle: [214, 266],
    rows: [
      {
        y: 228,
        from: 28,
        gap: 33,
        count: 14,
        base: [24, 14, 20],
        rim: [196, 112, 62],
        seat: [48, 17, 25],
      },
      {
        y: 248,
        from: 12,
        gap: 38,
        count: 13,
        base: [12, 8, 13],
        rim: [96, 54, 40],
        seat: [24, 10, 17],
      },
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
    {
      plane: "back",
      root: "top",
      x: 116,
      y: 0,
      w: 22,
      h: 62,
      amp: 1,
      phase: 0.4,
      paint(p) {
        const brass: Ink = { ramp: BRASS, tone: 0.24, z: 0.5 };
        p.line({ x: 11, y: 0 }, { x: 11, y: 40 }, { ramp: INK, tone: 0.6, z: 0.5 });
        p.ball(11, 48, 6, 7, { ramp: SKY, tone: 0.95, z: 0.5, unlit: true });
        p.ledge(5, 41, 13, 2, brass);
        p.ledge(7, 54, 9, 2, brass);
        for (const x of [5, 11, 17]) p.line({ x, y: 42 }, { x, y: 55 }, brass);
      },
    },
  ],

  paintSet(p) {
    stoneWall(
      p,
      { x: 0, y: 0, w: LOGICAL_W, h: 150 },
      { ramp: STONE, tone: 0.24, z: 0.72 },
      { w: 24, h: 11, seed: 11 },
    );
    paintSky(p);
    paintWindow(p);
    paintLoft(p);
    paintOrgan(p);
    // 창 아래 나무 징두리벽.
    p.rect(0, 131, LOGICAL_W, 20, { ramp: WOOD, tone: 0.2, z: 0.6 }, (x, y, o) => {
      const inX = x % 30;
      const frame = inX < 4 || y < 135 || y > 146;
      o.tone = frame ? 0.08 : -0.06;
      if (inX === 4 || y === 135) o.tone = -0.18;
      if (inX === 29 || y === 146) o.tone = 0.16;
    });
    p.ledge(0, 129, LOGICAL_W, 3, { ramp: WOOD, tone: 0.42, z: 0.58 });
    column(p, 110, 14, 150, 8, { ramp: STONE, tone: 0.34, z: 0.55 });
    column(p, 370, 14, 150, 8, { ramp: STONE, tone: 0.34, z: 0.55 });
    plankFloor(
      p,
      { x: 0, y: 150, w: LOGICAL_W, h: 61 },
      { ramp: WOOD, tone: 0.24, z: 0.56 },
      { vanish: { x: 240, y: 84 }, board: 27, seed: 42, z1: 0.45 },
    );
    for (let x = 0; x < LOGICAL_W; x += 1) {
      for (let y = 150; y < 155; y += 1) p.shade(x, y, -0.04 * (155 - y));
    }
    paintCandelabra(p, 56);
    paintCandelabra(p, 446);
    // 무대 앞턱.
    p.ledge(0, 209, LOGICAL_W, 5, { ramp: WOOD, tone: 0.52, z: 0.3 });
    p.rect(0, 214, LOGICAL_W, 24, { ramp: WOOD, tone: 0.14, z: 0.32 }, (x, y, o) => {
      const inX = wrap(x - 240, 48);
      if (inX < 3) o.tone = 0.1;
      else if (inX === 3 || y === 217) o.tone = -0.12;
      else if (inX === 47 || y === 233) o.tone = 0.1;
      else o.tone = hash2(Math.floor(x / 48), Math.floor(y / 6), 8) * 0.06 - 0.03;
    });
    for (const x of FOOTLIGHTS) {
      p.ball(x, 210, 5, 4, { ramp: BRASS, tone: 0.2, z: 0.28 });
      p.rect(x - 3, 207, 7, 2, { ramp: SKY, tone: 1, z: 0.28, unlit: true });
    }
    p.rect(0, 238, LOGICAL_W, LOGICAL_H - 238, { ramp: INK, tone: 0.12, z: 0.3 });
    p.poly(
      [
        { x: 222, y: 238 },
        { x: 258, y: 238 },
        { x: 270, y: 270 },
        { x: 210, y: 270 },
      ],
      { ramp: VELVET, tone: 0.3, z: 0.3 },
      (x, y, o) => {
        o.ny = -0.4;
        o.tone = Math.abs(x - 240) > 15 + (y - 238) * 0.36 ? 0.3 : -((y - 238) / 32) * 0.12;
      },
    );
  },

  paintBoard(p) {
    paintBoard(p, this.screen, { ramp: BRASS, tone: 0.2, z: 0.46 });
  },

  paintPodium(p) {
    const wood: Ink = { ramp: WOOD, tone: 0.24, z: 0.4 };
    p.poly(
      [
        { x: 113, y: 164 },
        { x: 143, y: 164 },
        { x: 140, y: 192 },
        { x: 116, y: 192 },
      ],
      wood,
      (x, y, o) => {
        const inset = x > 119 && x < 137 && y > 169 && y < 188;
        o.nx = x < 118 ? -0.6 : x > 138 ? 0.6 : 0;
        o.tone = inset ? -0.1 : 0.03;
        if (y === 169 || x === 119) o.tone = -0.2;
        if (y === 188 || x === 137) o.tone = 0.16;
      },
    );
    const brass: Ink = { ramp: BRASS, tone: 0.34, z: 0.38 };
    p.ball(128, 178, 5, 5, brass);
    p.ball(128, 178, 3, 3, { ...brass, tone: 0.12 });
    p.ledge(109, 160, 38, 4, { ...wood, tone: 0.44, z: 0.37 });
    p.ledge(112, 191, 32, 4, { ...wood, tone: 0.3, z: 0.38 });
    p.line({ x: 136, y: 160 }, { x: 133, y: 153 }, { ...brass, tone: 0.2 });
    p.rect(131, 151, 3, 3, { ramp: INK, tone: 0.8, z: 0.36 });
  },

  paintDesk(p) {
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
  },

  paintFront(p) {
    const velvet: Ink = { ramp: VELVET, tone: 0.1, z: 0.2 };
    drape(p, { x: 0, y: 0, w: 50, h: 212 }, velvet, {
      side: "left",
      gather: 0.56,
      pinch: 0.62,
      folds: 5,
      seed: 2,
    });
    drape(p, { x: 430, y: 0, w: 50, h: 212 }, velvet, {
      side: "right",
      gather: 0.56,
      pinch: 0.62,
      folds: 5,
      seed: 6,
    });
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
  },

  live(brush, plane, t, density) {
    if (plane === "prop") {
      for (const [i, { x, y }] of FLAMES.entries()) {
        const tall = hash2(Math.floor(t * 7 + i * 3), i, 5) > 0.45 ? 1 : 0;
        brush.fillRect(x - 1, y - 2, 3, 4, [255, 190, 88]);
        brush.fillRect(x, y - 3 - tall, 1, 4, [255, 226, 150]);
        brush.setPx(x, y, [255, 250, 226]);
      }
    }
    if (plane !== "front") return;
    for (let i = 0; i < 34 * density; i += 1) {
      const drift = t * (2.4 + hash2(i, 3, 91) * 3);
      const x = wrap(hash2(i, 1, 91) * 340 + 120 + Math.sin(t * 0.4 + i) * 7 + drift, LOGICAL_W);
      const y = wrap(hash2(i, 2, 91) * 170 + drift * 0.8, 200);
      if (Math.sin(t * 0.9 + i * 1.7) > -0.1) brush.setPx(x, y, [255, 224, 160], 190);
    }
  },
};
