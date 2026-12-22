// 비 내리는 네온 토론장.
import {
  hash2,
  type LightPool,
  LOGICAL_H,
  LOGICAL_W,
  makeRamp,
  type PixelSurface,
  type RGB,
  sampleRamp,
  sampleRampDither,
} from "../raster/surface";
import { type AudienceMember, type Venue, wrap } from "./venue";

const SKY_CYBER = makeRamp(["#04040c", "#08091a", "#0f102b", "#18153b", "#2d1646"]);
const METAL_WALL = makeRamp(["#070812", "#101222", "#1b2036", "#2c3452", "#485278"]);
const STAGE_METAL = makeRamp(["#05060c", "#0b0d17", "#141828", "#20273d", "#364261"]);
const NEON_CYAN = makeRamp(["#064e5c", "#0891b2", "#00e5ff", "#a5f3fc"]);
const NEON_MAG = makeRamp(["#4a0b30", "#9d174d", "#ff2e93", "#fbcfe8"]);

const BEACONS: readonly (readonly [number, number])[] = [
  [56, 30],
  [131, 20],
  [343, 18],
  [417, 26],
];
const RAIN = Array.from({ length: 110 }, (_, i) => ({
  x: hash2(i, 1, 505) * (LOGICAL_W + 80),
  y: hash2(i, 2, 505) * LOGICAL_H,
  speed: 180 + hash2(i, 3, 505) * 140,
  len: 11 + hash2(i, 4, 505) * 16,
  style: `rgba(165, 243, 252, ${(0.14 + hash2(i, 5, 505) * 0.22).toFixed(2)})`,
}));

const AUDIENCE: AudienceMember[] = [
  ...[34, 76, 118, 160, 320, 362, 404, 446].map(
    (x, i): AudienceMember => ({
      x,
      y: 228,
      base: [8, 8, 18],
      rim: i < 4 ? [255, 62, 156] : [0, 229, 255],
      seat: [14, 14, 28],
      variant: i,
      claps: i % 2 === 1 ? "on_applause" : "never",
    }),
  ),
  ...[18, 58, 98, 138, 178, 302, 342, 382, 422, 462].map(
    (x, i): AudienceMember => ({
      x,
      y: 246,
      base: [4, 4, 10],
      rim: i < 5 ? [255, 168, 72] : [168, 85, 247],
      seat: [8, 8, 18],
      variant: i + 1,
      claps: "on_applause",
    }),
  ),
];

function drawWetObsidianFloor(
  surf: PixelSurface,
  x: number,
  y: number,
  w: number,
  h: number,
  lightPools: readonly Required<Pick<LightPool, "x" | "y" | "rx" | "ry" | "tint" | "tintAlpha">>[],
): void {
  for (let py = 0; py < h; py += 1) {
    const rowT = py / Math.max(1, h - 1);
    const persp = 0.6 + rowT * 0.85;
    for (let px = 0; px < w; px += 1) {
      const wx = ((((px - w / 2) / persp + 1000) % 28) + 28) % 28;
      const seamV = wx < 1.0;
      const seamH = py % 8 === 0;
      const sheenStreak = Math.sin(py * 0.72 + Math.sin(px * 0.04) * 2) * 0.08;
      let lit = 0.22 + rowT * 0.14 + sheenStreak;
      if (seamH || seamV) lit *= 0.45;
      let col = sampleRampDither(STAGE_METAL, Math.max(0, Math.min(1, lit)), x + px, y + py);
      for (const pool of lightPools) {
        const dx = (x + px - pool.x) / pool.rx;
        const dy = (y + py - pool.y) / pool.ry;
        const d2 = dx * dx + dy * dy;
        if (d2 < 1) {
          const streak = py % 3 === 0 ? 1.25 : 0.72;
          const f = (1 - d2) ** 1.35 * pool.tintAlpha * streak;
          col = [
            Math.min(255, Math.round(col[0] + pool.tint[0] * f)),
            Math.min(255, Math.round(col[1] + pool.tint[1] * f)),
            Math.min(255, Math.round(col[2] + pool.tint[2] * f)),
          ];
        }
      }
      surf.setPx(x + px, y + py, col, 255);
    }
  }
}

export const NEON: Venue = {
  id: "cyber_neon",
  look: {
    dofTopRadius: 1.4,
    dofTopAlpha: 0.34,
    dofBottomRadius: 1.1,
    dofBottomAlpha: 0.38,
    reflectStrength: 0.48,
    reflectRipple: 2.0,
    bloomTightRadius: 4.5,
    bloomTightAlpha: 0.72,
    bloomWideRadius: 12,
    bloomWideAlpha: 0.48,
    keyLight: { x0: 66, y0: 0, w0: 34, w1: 142, rgb: [255, 88, 148], alpha: 0.28 },
    fillLights: [
      { x0: 414, y0: 0, w0: 34, x1: 338, y1: 196, w1: 148, rgb: [0, 229, 255], alpha: 0.24 },
      { x0: 240, y0: 0, w0: 24, x1: 222, y1: 196, w1: 72, rgb: [16, 255, 192], alpha: 0.14 },
    ],
    gradeTint: "rgba(255, 46, 147, 0.05)",
    gradeBlend: "screen",
    vigColor: "4, 3, 12",
    vigAlpha: 0.68,
  },
  screen: {
    x: 156,
    y: 26,
    w: 168,
    h: 58,
    accent: "#00e5ff",
    frame: NEON_CYAN,
    background: [8, 10, 24],
    wave: [
      [0, 229, 255],
      [255, 46, 147],
      [255, 196, 66],
    ],
    mode: "cyber_clean",
  },
  audience: AUDIENCE,
  bakeSet(backdrop, floor) {
    backdrop.fillDitherGradV(0, 0, LOGICAL_W, 152, SKY_CYBER);
    const farMist: readonly (readonly [number, number, number])[] = [
      [0, 38, 134],
      [58, 46, 146],
      [134, 42, 128],
      [308, 48, 138],
      [372, 42, 144],
      [430, 50, 124],
    ];
    for (const [tx, tw, th] of farMist) {
      backdrop.fillRect(tx, 150 - th, tw, th, [10, 10, 24]);
    }
    const towers: readonly (readonly [number, number, number])[] = [
      [12, 24, 98],
      [40, 32, 118],
      [80, 22, 86],
      [116, 30, 128],
      [164, 26, 94],
      [290, 28, 108],
      [326, 34, 130],
      [368, 26, 100],
      [402, 30, 122],
      [442, 26, 92],
    ];
    for (const [tx, tw, th] of towers) {
      const ty = 150 - th;
      backdrop.fillRect(tx, ty, tw, th, [13, 14, 32]);
      backdrop.fillRect(tx, ty, 2, th, [0, 165, 200], 92);
      backdrop.fillRect(tx + tw - 2, ty, 2, th, [220, 42, 125], 88);
      for (let wy = ty + 6; wy < 142; wy += 5) {
        for (let wx = tx + 4; wx < tx + tw - 4; wx += 4) {
          if (hash2(wx, wy, 303) > 0.54) {
            const wc: RGB =
              hash2(wx, wy, 19) > 0.68
                ? [0, 229, 255]
                : hash2(wx, wy, 31) > 0.5
                  ? [255, 62, 156]
                  : [255, 196, 86];
            backdrop.fillRect(wx, wy, 2, 1, wc, 190);
          }
        }
      }
      if (th > 105) {
        const bc: RGB = tx < 240 ? [255, 46, 147] : [0, 229, 255];
        backdrop.fillRect(tx + 4, ty + 3, tw - 8, 2, bc);
      }
    }
    for (let x = 24; x < LOGICAL_W; x += 96) {
      backdrop.fillRect(x, 0, 10, 152, sampleRamp(METAL_WALL, 0.25));
      backdrop.fillRect(x + 2, 0, 2, 152, sampleRamp(METAL_WALL, 0.68));
      backdrop.fillRect(x + 8, 0, 1, 152, sampleRamp(NEON_CYAN, 0.48));
    }
    backdrop.fillRect(0, 0, LOGICAL_W, 14, sampleRamp(METAL_WALL, 0.16));
    backdrop.fillRect(0, 14, LOGICAL_W, 2, sampleRamp(NEON_CYAN, 0.72));
    backdrop.drawLine(24, 16, 120, 62, sampleRamp(METAL_WALL, 0.45));
    backdrop.drawLine(456, 16, 360, 62, sampleRamp(METAL_WALL, 0.45));

    drawWetObsidianFloor(floor, 0, 150, LOGICAL_W, 62, [
      { x: 128, y: 176, rx: 102, ry: 34, tint: [255, 86, 130], tintAlpha: 0.46 },
      { x: 222, y: 178, rx: 52, ry: 24, tint: [16, 240, 190], tintAlpha: 0.3 },
      { x: 338, y: 174, rx: 118, ry: 32, tint: [0, 229, 255], tintAlpha: 0.48 },
      { x: 374, y: 168, rx: 46, ry: 18, tint: [255, 64, 88], tintAlpha: 0.56 },
    ]);
    floor.fillRect(0, 209, LOGICAL_W, 3, sampleRamp(NEON_MAG, 0.88));
    floor.fillRect(0, 210, LOGICAL_W, 1, [255, 220, 245]);
    floor.fillDitherGradV(0, 212, LOGICAL_W, 58, makeRamp(["#090814", "#06050e", "#030308"]));
  },
  bakePodium(body, glow) {
    const px = 128;
    const py = 162;
    body.fillEllipse(px, py + 32, 24, 5, [0, 0, 0], 195, true);
    body.fillRect(px - 13, py, 26, 30, sampleRamp(METAL_WALL, 0.35));
    body.fillRect(px - 11, py + 2, 22, 26, [12, 14, 26]);
    body.fillRect(px - 1, py + 4, 2, 22, [255, 110, 62]);
    glow.fillRect(px - 1, py + 4, 2, 22, [255, 120, 72], 240);
    body.fillRect(px - 17, py - 3, 34, 4, sampleRamp(METAL_WALL, 0.72));
    body.fillRect(px - 17, py - 2, 34, 1, [255, 184, 92]);
    glow.fillRect(px - 17, py - 2, 34, 1, [255, 158, 62], 185);
  },
  bakeDesk(body, glow) {
    const x = 250;
    const y = 164;
    const w = 176;
    body.fillEllipse(x + w / 2, y + 26, w * 0.54, 6, [0, 0, 0], 215, true);
    body.fillRect(x, y + 2, w, 24, [13, 17, 30]);
    body.fillRect(x, y + 1, w, 2, [0, 229, 255]);
    glow.fillRect(x, y + 1, w, 2, [0, 229, 255], 225);
    body.fillRect(x, y + 23, w, 1, [255, 46, 147]);
    glow.fillRect(x, y + 23, w, 1, [255, 46, 147], 200);
    for (let sx = x + 14; sx < x + w - 12; sx += 22) {
      body.drawLine(sx, y + 4, sx + 8, y + 21, [34, 211, 238], 80);
    }
    const px = x + 62;
    const py = y - 16;
    body.drawLine(px, py - 9, px + 7, py, [0, 229, 255]);
    body.drawLine(px + 7, py, px, py + 9, [0, 229, 255]);
    body.drawLine(px, py + 9, px - 7, py, [0, 229, 255]);
    body.drawLine(px - 7, py, px, py - 9, [0, 229, 255]);
    body.drawLine(px, py - 9, px, py + 9, [165, 243, 252], 180);
    glow.drawLine(px, py - 9, px + 7, py, [0, 229, 255], 235);
    glow.drawLine(px + 7, py, px, py + 9, [0, 229, 255], 235);
    glow.drawLine(px, py + 9, px - 7, py, [0, 229, 255], 235);
    glow.drawLine(px - 7, py, px, py - 9, [0, 229, 255], 235);
    glow.fillEllipse(px, py, 3, 3, [165, 243, 252], 190);
  },
  bakeProps(_body, glow) {
    glow.fillRect(0, 14, LOGICAL_W, 2, [0, 229, 255], 130);
    glow.fillRect(0, 209, LOGICAL_W, 3, [255, 46, 147], 165);
  },
  liveProps(body, glow, t) {
    if (Math.sin(t * 3.5) <= -0.2) return;
    for (const [x, y] of BEACONS) {
      body.fillRect(x, y, 2, 2, [255, 64, 96]);
      glow.fillEllipse(x, y, 3, 3, [255, 46, 92], 210);
    }
  },
  drawAir(ctx, scale, t, density) {
    const span = LOGICAL_W + 80;
    ctx.lineWidth = 1.2;
    for (let i = 0; i < RAIN.length * density; i += 1) {
      const drop = RAIN[i];
      const x = wrap(drop.x - t * drop.speed * 0.22, span) - 40;
      const y = ((drop.y + t * drop.speed) % (LOGICAL_H + 30)) - 20;
      ctx.strokeStyle = drop.style;
      ctx.beginPath();
      ctx.moveTo(x * scale, y * scale);
      ctx.lineTo((x - drop.len * 0.22) * scale, (y + drop.len) * scale);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgb(125, 211, 252)";
    for (let i = 0; i < 6; i += 1) {
      const phase = (t * 1.4 + i * 0.37) % 1;
      ctx.globalAlpha = (1 - phase) * 0.35;
      ctx.beginPath();
      ctx.ellipse(
        (52 + i * 68) * scale,
        (182 + (i % 2) * 14) * scale,
        phase * 18,
        phase * 4.5,
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
    }
  },
};
