// 노을 바다가 보이는 스튜디오.

import { drawWoodPlankFloor } from "../raster/materials";
import {
  bayerThreshold,
  createLayer,
  hash2,
  LOGICAL_W,
  makeRamp,
  type PixelBrush,
  type PixelSurface,
  type RGB,
  sampleRamp,
} from "../raster/surface";
import { drawHeart } from "./props";
import { type AudienceMember, type Venue, wrap } from "./venue";

const SKY_STUDIO = makeRamp([
  "#172347",
  "#24406e",
  "#386894",
  "#5c8cb0",
  "#d4857a",
  "#f6bd78",
  "#ffe49e",
]);
const WATER_RAMP = makeRamp(["#0c2a3f", "#13425c", "#1d657e", "#2d92a6", "#58c4cf"]);
const STUDIO_WOOD = makeRamp(["#21222e", "#3a2d28", "#614232", "#8e603f", "#be8852", "#e3b26d"]);
const AQUA_LED = makeRamp(["#0d4a5a", "#1490a3", "#22d3ee", "#a5f3fc"]);
const CORAL = makeRamp(["#5c1d2a", "#9c2e3f", "#dc5454", "#fb926e", "#ffd3b6"]);
const BRASS_STUDIO = makeRamp(["#422f12", "#7d5a20", "#b88732", "#edc35a", "#fff0a8"]);
const LEAF = makeRamp(["#0c3329", "#155942", "#228c5c", "#4ade80"]);

const WATER = { x: 0, y: 114, w: LOGICAL_W, h: 36 };
const HEARTS = Array.from({ length: 5 }, (_, i) => ({
  x: 68 + i * 86 + (i % 2) * 18,
  offset: i * 26,
  color: (i % 2 === 0 ? [251, 113, 133] : [251, 191, 36]) as RGB,
}));

/**
 * 물결은 sin(a + wt) 합이다. 덧셈정리로 픽셀별 sin/cos를 한 번만 구해 두면
 * 프레임마다 삼각함수 34,560회가 4회로 줄어든다.
 */
function createWaterMotion() {
  const ctx = createLayer(WATER.w, WATER.h);
  const image = ctx.createImageData(WATER.w, WATER.h);
  const out = new Uint32Array(image.data.buffer);
  const n = WATER.w * WATER.h;
  const base = new Float32Array(n);
  const waves = Array.from({ length: 4 }, () => new Float32Array(n));
  const colors = WATER_RAMP.map(([r, g, b]) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0);
  for (let i = 0; i < n; i += 1) {
    const x = i % WATER.w;
    const y = WATER.y + Math.floor(i / WATER.w);
    const mullion = (x % 96 < 8 && x !== 0) || x >= 474;
    const level = 0.25 + (1 - (y - WATER.y) / WATER.h) * 0.5;
    // 디더 문턱을 미리 더해 두면 램프 단계가 곧 floor 값이 된다.
    base[i] = mullion ? -1 : level * (colors.length - 1) + 1 - bayerThreshold(x, y);
    const gain = colors.length - 1;
    waves[0][i] = Math.sin(x * 0.14 + y * 0.5) * 0.12 * gain;
    waves[1][i] = Math.cos(x * 0.14 + y * 0.5) * 0.12 * gain;
    waves[2][i] = Math.sin(x * 0.05) * 0.08 * gain;
    waves[3][i] = Math.cos(x * 0.05) * 0.08 * gain;
  }
  return (target: CanvasRenderingContext2D, t: number) => {
    const c1 = Math.cos(t * 2.2);
    const s1 = Math.sin(t * 2.2);
    const c2 = Math.cos(t * 1.4);
    const s2 = Math.sin(t * 1.4);
    for (let i = 0; i < n; i += 1) {
      if (base[i] < 0) continue;
      const step =
        base[i] + waves[0][i] * c1 + waves[1][i] * s1 + waves[2][i] * c2 - waves[3][i] * s2;
      out[i] = colors[Math.max(0, Math.min(colors.length - 1, step | 0))];
    }
    ctx.putImageData(image, 0, 0);
    target.drawImage(ctx.canvas, WATER.x, WATER.y);
  };
}

const AUDIENCE: AudienceMember[] = [
  ...[36, 78, 120, 162, 318, 360, 402, 444].map(
    (x, i): AudienceMember => ({
      x,
      y: 228,
      base: [20, 32, 46],
      rim: [88, 220, 232],
      seat: [16, 48, 62],
      variant: i,
      claps: i === 1 || i === 5 || i === 6 ? "always" : "on_applause",
    }),
  ),
  ...[18, 60, 102, 144, 186, 294, 336, 378, 420, 462].map(
    (x, i): AudienceMember => ({
      x,
      y: 246,
      base: [12, 20, 32],
      rim: [251, 191, 96],
      seat: [12, 32, 44],
      variant: i + 1,
      claps: i === 2 || i === 7 ? "always" : "on_applause",
    }),
  ),
];

function drawPixelCloud(surf: PixelSurface, cx: number, cy: number, scale = 1): void {
  const puffs: readonly (readonly [number, number, number, number])[] = [
    [-22, 2, 11, 6],
    [-12, -2, 14, 9],
    [0, -5, 16, 11],
    [13, -1, 13, 8],
    [24, 3, 10, 5],
  ];
  for (const [dx, dy, rx, ry] of puffs) {
    surf.fillEllipse(
      cx + dx * scale,
      cy + (dy + 3) * scale,
      rx * scale,
      ry * 0.72 * scale,
      [194, 128, 128],
    );
  }
  for (const [dx, dy, rx, ry] of puffs) {
    surf.fillEllipse(cx + dx * scale, cy + dy * scale, rx * scale, ry * scale, [252, 218, 178]);
  }
  for (const [dx, dy, rx, ry] of puffs) {
    surf.fillEllipse(
      cx + dx * scale,
      cy + (dy - 2.5) * scale,
      rx * 0.72 * scale,
      ry * 0.52 * scale,
      [255, 244, 218],
    );
  }
}

function drawPottedPlant(surf: PixelBrush, cx: number, footY: number): void {
  surf.fillEllipse(cx, footY, 12, 3, [10, 18, 28], 145, true);
  surf.fillRect(cx - 8, footY - 12, 16, 12, sampleRamp(CORAL, 0.42));
  surf.fillRect(cx - 9, footY - 14, 18, 3, sampleRamp(CORAL, 0.65));
  surf.fillRect(cx - 7, footY - 11, 4, 10, sampleRamp(CORAL, 0.72));
  const fronds: readonly (readonly [number, number, number, number])[] = [
    [-8, -22, 6, 4],
    [8, -20, 6, 4],
    [-4, -30, 6, 5],
    [5, -28, 6, 5],
    [0, -34, 7, 5],
  ];
  for (const [dx, dy, rx, ry] of fronds) {
    surf.drawLine(cx, footY - 14, cx + dx, footY + dy, sampleRamp(LEAF, 0.25));
    surf.fillEllipse(cx + dx, footY + dy, rx, ry, sampleRamp(LEAF, 0.45));
    surf.fillEllipse(cx + dx - 1, footY + dy - 1, rx * 0.65, ry * 0.55, sampleRamp(LEAF, 0.85));
  }
}

export const STUDIO: Venue = {
  id: "twilight_studio",
  look: {
    dofTopRadius: 0.65,
    dofTopAlpha: 0.2,
    dofBottomRadius: 0.85,
    dofBottomAlpha: 0.28,
    reflectStrength: 0.26,
    reflectRipple: 1.1,
    bloomTightRadius: 3.5,
    bloomTightAlpha: 0.54,
    bloomWideRadius: 8,
    bloomWideAlpha: 0.32,
    keyLight: { x0: 84, y0: 0, w0: 36, w1: 136, rgb: [255, 224, 132], alpha: 0.24 },
    fillLights: [
      { x0: 410, y0: 0, w0: 30, x1: 338, y1: 192, w1: 134, rgb: [34, 211, 238], alpha: 0.16 },
    ],
    gradeTint: "rgba(34, 211, 238, 0.05)",
    gradeBlend: "soft-light",
    vigColor: "8, 18, 30",
    vigAlpha: 0.38,
  },
  screen: {
    x: 162,
    y: 26,
    w: 156,
    h: 58,
    accent: "#22d3ee",
    frame: BRASS_STUDIO,
    background: [14, 24, 38],
    wave: [
      [34, 211, 238],
      [251, 191, 36],
      [52, 211, 153],
    ],
    mode: "studio",
  },
  audience: AUDIENCE,
  bakeSet(backdrop, floor) {
    backdrop.fillDitherGradV(0, 0, LOGICAL_W, 118, SKY_STUDIO);
    drawPixelCloud(backdrop, 72, 46, 0.95);
    drawPixelCloud(backdrop, 148, 62, 0.72);
    drawPixelCloud(backdrop, 344, 44, 1.0);
    drawPixelCloud(backdrop, 424, 64, 0.76);
    for (let x = 0; x < LOGICAL_W; x += 1) {
      const hill = Math.round(108 - Math.sin(x * 0.024) * 9 - Math.sin(x * 0.068) * 4);
      backdrop.fillRect(x, hill, 1, 118 - hill, [34, 58, 86]);
    }
    backdrop.fillRect(318, 92, 5, 16, [242, 238, 224]);
    backdrop.fillRect(318, 97, 5, 3, [220, 72, 72]);
    backdrop.fillRect(317, 90, 7, 3, [255, 224, 120]);
    const towers: readonly (readonly [number, number, number])[] = [
      [16, 16, 26],
      [34, 12, 36],
      [52, 18, 22],
      [76, 14, 40],
      [104, 18, 24],
      [352, 14, 38],
      [372, 18, 28],
      [396, 12, 44],
      [416, 20, 26],
      [442, 16, 32],
    ];
    for (const [tx, tw, th] of towers) {
      const ty = 114 - th;
      backdrop.fillRect(tx, ty, tw, th, [22, 40, 66]);
      backdrop.fillRect(tx, ty, 2, th, [64, 100, 134]);
      for (let wy = ty + 4; wy < 110; wy += 5) {
        for (let wx = tx + 3; wx < tx + tw - 3; wx += 4) {
          if (hash2(wx, wy, 77) > 0.45) {
            backdrop.fillRect(
              wx,
              wy,
              2,
              2,
              hash2(wx, wy, 19) > 0.5 ? [255, 224, 130] : [125, 232, 245],
            );
          }
        }
      }
    }
    for (const mx of [0, 96, 192, 288, 384, 474]) {
      backdrop.fillRect(mx, 0, 8, 152, [28, 38, 52]);
      backdrop.fillRect(mx + 1, 0, 2, 152, sampleRamp(STUDIO_WOOD, 0.58));
      backdrop.fillRect(mx + 5, 0, 1, 152, sampleRamp(AQUA_LED, 0.42));
    }
    backdrop.fillRect(0, 0, LOGICAL_W, 12, [22, 32, 46]);
    backdrop.fillRect(0, 12, LOGICAL_W, 3, sampleRamp(BRASS_STUDIO, 0.78));
    backdrop.fillRect(0, 84, LOGICAL_W, 2, [34, 48, 66]);

    drawWoodPlankFloor(
      floor,
      0,
      150,
      LOGICAL_W,
      62,
      STUDIO_WOOD,
      [
        { x: 128, y: 176, rx: 95, ry: 34, strength: 0.52, tint: [255, 220, 120], tintAlpha: 0.36 },
        { x: 222, y: 178, rx: 64, ry: 28, strength: 0.28, tint: [52, 211, 153], tintAlpha: 0.2 },
        { x: 338, y: 176, rx: 118, ry: 32, strength: 0.4, tint: [34, 211, 238], tintAlpha: 0.28 },
      ],
      99,
    );
    floor.fillRect(0, 209, LOGICAL_W, 3, sampleRamp(AQUA_LED, 0.82));
    floor.fillRect(0, 210, LOGICAL_W, 1, sampleRamp(AQUA_LED, 0.98));
    floor.fillDitherGradV(0, 212, LOGICAL_W, 26, makeRamp(["#163447", "#112838", "#0c1c28"]));
    floor.fillDitherGradV(0, 238, LOGICAL_W, 32, makeRamp(["#0b1824", "#08121c"]));
  },
  bakePodium(body, glow) {
    const px = 128;
    const py = 162;
    body.fillEllipse(px, py + 32, 24, 5, [10, 18, 28], 150, true);
    body.fillRect(px - 14, py, 28, 30, sampleRamp(CORAL, 0.48));
    body.fillRect(px - 12, py + 2, 24, 26, sampleRamp(CORAL, 0.32));
    body.fillRect(px - 10, py + 6, 20, 4, sampleRamp(BRASS_STUDIO, 0.88));
    body.fillRect(px - 10, py + 14, 20, 2, sampleRamp(AQUA_LED, 0.88));
    glow.fillRect(px - 10, py + 14, 20, 2, sampleRamp(AQUA_LED, 0.95), 200);
    body.fillRect(px - 17, py - 3, 34, 5, sampleRamp(BRASS_STUDIO, 0.74));
    body.fillRect(px - 17, py - 3, 34, 1, sampleRamp(BRASS_STUDIO, 0.98));
    body.drawLine(px + 8, py - 3, px + 5, py - 11, [203, 213, 225]);
    body.fillRect(px + 3, py - 12, 3, 2, [34, 211, 238]);
    glow.setPx(px + 4, py - 11, [165, 243, 252], 210);
  },
  bakeDesk(body, glow) {
    const x = 250;
    const y = 164;
    const w = 176;
    body.fillEllipse(x + w / 2, y + 26, w * 0.52, 6, [8, 16, 26], 160, true);
    body.fillRect(x, y + 2, w, 24, sampleRamp(STUDIO_WOOD, 0.48));
    body.fillRect(x + 2, y + 4, w - 4, 2, sampleRamp(AQUA_LED, 0.82));
    glow.fillRect(x + 2, y + 4, w - 4, 2, sampleRamp(AQUA_LED, 0.95), 210);
    for (let sx = x + 6; sx < x + w - 4; sx += 8) {
      body.fillRect(sx, y + 8, 2, 16, sampleRamp(STUDIO_WOOD, 0.25));
    }
    body.fillRect(x - 4, y - 2, w + 8, 5, sampleRamp(STUDIO_WOOD, 0.78));
    body.fillRect(x - 4, y - 2, w + 8, 1, [255, 245, 220]);
    body.fillRect(x + 56, y - 6, 4, 4, [248, 250, 252]);
    body.setPx(x + 60, y - 5, [248, 250, 252]);
    body.fillRect(x + 112, y - 6, 4, 4, [251, 146, 60]);
    body.setPx(x + 116, y - 5, [251, 146, 60]);
    body.fillRect(x + w - 20, y - 4, 12, 2, [52, 211, 153]);
    body.fillRect(x + w - 19, y - 6, 10, 2, [251, 191, 36]);
    for (const mx of [x + 16, x + 72, x + 130]) {
      body.drawLine(mx, y - 2, mx - 2, y - 10, [203, 213, 225]);
      body.fillRect(mx - 3, y - 11, 3, 2, [251, 191, 36]);
      glow.setPx(mx - 2, y - 10, [253, 224, 71], 195);
    }
  },
  bakeProps(body, glow) {
    glow.fillEllipse(320, 91, 6, 4, [255, 228, 128], 180, true);
    drawPottedPlant(body, 32, 186);
    drawPottedPlant(body, 450, 186);
    glow.fillRect(0, 209, LOGICAL_W, 3, sampleRamp(AQUA_LED, 0.85), 145);
  },
  createBackdropMotion: createWaterMotion,
  liveProps(body, glow, t) {
    for (let y = 116; y < 148; y += 2) {
      const span = 10 + Math.floor(((y - 116) / 32) * 28);
      const x = 240 - Math.floor(span / 2) + Math.round(Math.sin(t * 2.6 + y * 0.7) * 4);
      body.fillRect(x, y, span, 1, [255, 224, 150], 175);
      glow.fillRect(x, y, span, 1, [255, 210, 110], 75);
    }
    const boat = 136 + Math.round(Math.sin(t * 0.35) * 18);
    body.fillRect(boat, 126, 14, 3, [242, 240, 232]);
    body.fillRect(boat + 3, 123, 8, 3, [235, 92, 88]);
    body.fillRect(boat + 5, 124, 2, 1, [255, 230, 130]);
    body.fillRect(boat + 8, 124, 2, 1, [255, 230, 130]);
    glow.setPx(boat + 1, 125, [255, 220, 110], 180);
  },
  liveForeground(body, glow, t) {
    for (const heart of HEARTS) {
      const y = Math.round(252 - ((t * 18 + heart.offset) % 116));
      drawHeart(
        body,
        glow,
        Math.round(heart.x + Math.sin(t * 2.5 + heart.offset) * 4),
        y,
        heart.color,
      );
    }
  },
  drawAir(ctx, scale, t, density) {
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 24 * density; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? "rgba(253, 224, 71, 0.36)" : "rgba(103, 232, 249, 0.36)";
      const x = (i * 53 + Math.sin(t * 0.9 + i) * 14) % LOGICAL_W;
      ctx.fillRect(Math.round(x * scale), Math.round(wrap(i * 29 - t * 10, 210) * scale), 2.5, 2.5);
    }
  },
};
