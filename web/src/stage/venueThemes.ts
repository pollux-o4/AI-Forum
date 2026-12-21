// Pure-code HD-2D / Hi-Bit multi-venue renderers: hd2d_hall, twilight_studio, cyber_neon.

import type {
  CharacterActionState,
  Participant,
  PerfQualityTier,
  VenueTheme,
} from "../protocol/forum";
import type { Hd2dSceneFrame } from "./hd2dCompositor";
import {
  type CharacterVariantId,
  drawAudienceSilhouette,
  getCharacterSprite,
} from "./hibitCharacters";
import {
  drawPixelJumbotron,
  drawVelvetCurtain,
  drawWallSconce,
  drawWoodPanelWall,
  drawWoodPlankFloor,
  hash2,
  type LightPool,
  LOGICAL_H,
  LOGICAL_W,
  makeRamp,
  PixelSurface,
  type RGB,
  sampleRamp,
  sampleRampDither,
} from "./pixelCore";

export interface VenueAnchorSpec {
  participant: Participant;
  variant: CharacterVariantId;
  blitX: number;
  blitY: number;
  anchorX: number;
  anchorY: number;
  labelY: number;
}

interface JumbotronRect {
  x: number;
  y: number;
  w: number;
  h: number;
  accent: string;
}

export interface VenueRenderState {
  participants: readonly Participant[];
  characterStates: Readonly<Record<string, CharacterActionState>>;
  heatPct: number;
  rebuttalActive: boolean;
  audienceClapping: boolean;
  upvoteBurst: boolean;
  isPreview: boolean;
  hopOffsets?: Readonly<Record<string, number>>;
}

export interface RenderedVenueFrame {
  scene: Hd2dSceneFrame;
  anchors: readonly VenueAnchorSpec[];
  jumbotronRect: JumbotronRect;
}

export interface VenueRenderer {
  readonly venue: VenueTheme;
  render(state: VenueRenderState, t: number): RenderedVenueFrame;
}

// Color ramps for all 3 venues
const WOOD_WALL = makeRamp(["#160c0f", "#261616", "#3d2320", "#593528", "#7a4c34", "#a36c46"]);
const MOLDING = makeRamp(["#140a0c", "#2d1814", "#4f2f22", "#78492f", "#a86f44", "#d9a262"]);
const BRASS_HALL = makeRamp(["#2c1c0b", "#5c3b15", "#966321", "#d19336", "#f5c25e", "#ffeda2"]);
const CURTAIN = makeRamp(["#090b1d", "#111636", "#1c2552", "#2b3873", "#41539c", "#677dc7"]);
const STAGE_WOOD = makeRamp([
  "#140a0c",
  "#261513",
  "#42241a",
  "#663923",
  "#945732",
  "#c78146",
  "#f0b46b",
]);
const FLOOR_DARK = makeRamp(["#08060c", "#120c14", "#1f141e", "#2d1c24"]);
const CARPET = makeRamp(["#2b0d14", "#4a1622", "#732333", "#a33548"]);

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

const SKY_CYBER = makeRamp(["#04040c", "#08091a", "#0f102b", "#18153b", "#2d1646"]);
const METAL_WALL = makeRamp(["#070812", "#101222", "#1b2036", "#2c3452", "#485278"]);
const STAGE_METAL = makeRamp(["#05060c", "#0b0d17", "#141828", "#20273d", "#364261"]);
const NEON_CYAN = makeRamp(["#064e5c", "#0891b2", "#00e5ff", "#a5f3fc"]);
const NEON_MAG = makeRamp(["#4a0b30", "#9d174d", "#ff2e93", "#fbcfe8"]);

const PANEL_SLOTS: readonly { variant: CharacterVariantId; blitX: number }[] = [
  { variant: "founder", blitX: 252 },
  { variant: "cto", blitX: 306 },
  { variant: "guest", blitX: 360 },
];

export function makeShowcaseParticipants(): Participant[] {
  return [
    {
      id: "preview-keynote",
      name: "기조연설자",
      role: "keynote_speaker",
      perspective: { domain: "전략", lens: "구조 분석", provocation_level: 35 },
    },
    {
      id: "preview-mod",
      name: "모더레이터",
      role: "moderator",
      perspective: { domain: "진행", lens: "균형 조율", provocation_level: 40 },
    },
    {
      id: "preview-founder",
      name: "창업가",
      role: "presenter",
      perspective: { domain: "프로덕트", lens: "속도 혁명", provocation_level: 80 },
    },
    {
      id: "preview-cto",
      name: "CTO",
      role: "presenter",
      perspective: { domain: "보안", lens: "엔터프라이즈 신뢰", provocation_level: 68 },
    },
    {
      id: "preview-guest",
      name: "초청 패널",
      role: "guest_panelist",
      perspective: { domain: "투자", lens: "유통 해자", provocation_level: 74 },
    },
  ];
}

export function computeVenueAnchors(participants: readonly Participant[]): VenueAnchorSpec[] {
  const nonAudience = participants.filter((p) => p.role !== "audience");
  const anchors: VenueAnchorSpec[] = [];
  const panelMembers = nonAudience.filter(
    (p) => p.role !== "keynote_speaker" && p.role !== "moderator",
  );

  let keynoteUsed = false;
  let modUsed = false;

  for (const participant of nonAudience) {
    if (participant.role === "keynote_speaker" && !keynoteUsed) {
      keynoteUsed = true;
      anchors.push({
        participant,
        variant: "keynote",
        blitX: 96,
        blitY: 124,
        anchorX: 128,
        anchorY: 152,
        labelY: 196,
      });
    } else if (participant.role === "moderator" && !modUsed) {
      modUsed = true;
      anchors.push({
        participant,
        variant: "moderator",
        blitX: 190,
        blitY: 127,
        anchorX: 222,
        anchorY: 155,
        labelY: 197,
      });
    } else {
      const idx = Math.max(0, panelMembers.indexOf(participant));
      const count = panelMembers.length;
      let blitX = PANEL_SLOTS[idx % PANEL_SLOTS.length].blitX;
      if (count === 1) {
        blitX = 306;
      } else if (count === 2) {
        blitX = idx === 0 ? 270 : 342;
      } else if (count > 3) {
        const span = 128;
        blitX = Math.round(244 + (idx / Math.max(1, count - 1)) * span);
      }
      const variant: CharacterVariantId =
        participant.role === "guest_panelist" ? "guest" : idx % 2 === 0 ? "founder" : "cto";
      anchors.push({
        participant,
        variant,
        blitX,
        blitY: 120,
        anchorX: blitX + 32,
        anchorY: 148,
        labelY: 194,
      });
    }
  }
  return anchors;
}

function bakeBlur(source: HTMLCanvasElement, radius: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = source.width;
  c.height = source.height;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.filter = `blur(${radius}px)`;
    ctx.drawImage(source, 0, 0);
    ctx.filter = "none";
  }
  return c;
}

function drawPixelHeart(s: PixelSurface, e: PixelSurface, cx: number, cy: number, col: RGB): void {
  const pts: readonly (readonly [number, number])[] = [
    [-2, -1],
    [-1, -2],
    [0, -1],
    [1, -2],
    [2, -1],
    [-2, 0],
    [-1, 0],
    [0, 0],
    [1, 0],
    [2, 0],
    [-1, 1],
    [0, 1],
    [1, 1],
    [0, 2],
  ];
  for (const [dx, dy] of pts) {
    s.setPx(cx + dx, cy + dy, col);
    e.setPx(cx + dx, cy + dy, col, 175);
  }
  s.setPx(cx - 1, cy - 1, [255, 240, 245]);
}

function drawRebuttalArc(
  s: PixelSurface,
  e: PixelSurface,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  t: number,
): void {
  const segs = 10;
  let px = x0;
  let py = y0;
  for (let i = 1; i <= segs; i += 1) {
    const f = i / segs;
    const jitter = i === segs ? 0 : (hash2(i, Math.floor(t * 14), 808) - 0.5) * 10;
    const nx = Math.round(x0 + (x1 - x0) * f);
    const ny = Math.round(y0 + (y1 - y0) * f - Math.sin(f * Math.PI) * 11 + jitter);
    s.drawLine(px, py, nx, ny, [255, 238, 175]);
    e.drawLine(px, py, nx, ny, [255, 52, 92], 255);
    e.drawLine(px, py - 1, nx, ny - 1, [255, 200, 92], 195);
    px = nx;
    py = ny;
  }
  e.fillEllipse(x0, y0, 5, 5, [255, 92, 120], 225);
  e.fillEllipse(x1, y1, 5, 5, [255, 210, 100], 235);
}

function drawHallProps(
  chars: PixelSurface,
  emissive: PixelSurface,
  mode: "hall" | "studio" | "cyber",
): void {
  // Podium centered at x=128
  const px = 128;
  const py = 162;
  if (mode === "hall") {
    chars.fillEllipse(px, py + 32, 24, 5, [8, 5, 10], 175, true);
    chars.fillRect(px - 14, py, 28, 30, sampleRamp(WOOD_WALL, 0.48));
    chars.fillRect(px - 12, py + 2, 24, 26, sampleRamp(WOOD_WALL, 0.24));
    chars.strokeRect(px - 10, py + 4, 20, 22, sampleRamp(BRASS_HALL, 0.72));
    chars.drawLine(px, py + 9, px + 5, py + 15, sampleRamp(BRASS_HALL, 0.96));
    chars.drawLine(px + 5, py + 15, px, py + 21, sampleRamp(BRASS_HALL, 0.96));
    chars.drawLine(px, py + 21, px - 5, py + 15, sampleRamp(BRASS_HALL, 0.96));
    chars.drawLine(px - 5, py + 15, px, py + 9, sampleRamp(BRASS_HALL, 0.96));
    chars.fillRect(px - 17, py - 3, 34, 5, sampleRamp(MOLDING, 0.72));
    chars.fillRect(px - 17, py - 3, 34, 1, sampleRamp(BRASS_HALL, 0.98));
    chars.fillRect(px - 17, py + 28, 34, 4, sampleRamp(MOLDING, 0.35));
    chars.drawLine(px + 9, py - 3, px + 6, py - 10, [148, 163, 184]);
    chars.fillRect(px + 4, py - 11, 3, 2, [245, 200, 90]);
    emissive.setPx(px + 5, py - 10, [255, 225, 130], 220);
  } else if (mode === "studio") {
    chars.fillEllipse(px, py + 32, 24, 5, [10, 18, 28], 150, true);
    chars.fillRect(px - 14, py, 28, 30, sampleRamp(CORAL, 0.48));
    chars.fillRect(px - 12, py + 2, 24, 26, sampleRamp(CORAL, 0.32));
    chars.fillRect(px - 10, py + 6, 20, 4, sampleRamp(BRASS_STUDIO, 0.88));
    chars.fillRect(px - 10, py + 14, 20, 2, sampleRamp(AQUA_LED, 0.88));
    emissive.fillRect(px - 10, py + 14, 20, 2, sampleRamp(AQUA_LED, 0.95), 200);
    chars.fillRect(px - 17, py - 3, 34, 5, sampleRamp(BRASS_STUDIO, 0.74));
    chars.fillRect(px - 17, py - 3, 34, 1, sampleRamp(BRASS_STUDIO, 0.98));
    chars.drawLine(px + 8, py - 3, px + 5, py - 11, [203, 213, 225]);
    chars.fillRect(px + 3, py - 12, 3, 2, [34, 211, 238]);
    emissive.setPx(px + 4, py - 11, [165, 243, 252], 210);
  } else {
    chars.fillEllipse(px, py + 32, 24, 5, [0, 0, 0], 195, true);
    chars.fillRect(px - 13, py, 26, 30, sampleRamp(METAL_WALL, 0.35));
    chars.fillRect(px - 11, py + 2, 22, 26, [12, 14, 26]);
    chars.fillRect(px - 1, py + 4, 2, 22, [255, 110, 62]);
    emissive.fillRect(px - 1, py + 4, 2, 22, [255, 120, 72], 240);
    chars.fillRect(px - 17, py - 3, 34, 4, sampleRamp(METAL_WALL, 0.72));
    chars.fillRect(px - 17, py - 2, 34, 1, [255, 184, 92]);
    emissive.fillRect(px - 17, py - 2, 34, 1, [255, 158, 62], 185);
  }
}

function drawDesk(
  chars: PixelSurface,
  emissive: PixelSurface,
  mode: "hall" | "studio" | "cyber",
): void {
  const x = 250;
  const y = 164;
  const w = 176;
  if (mode === "hall") {
    chars.fillEllipse(x + w / 2, y + 26, w * 0.52, 6, [8, 5, 10], 185, true);
    chars.fillRect(x, y + 2, w, 24, sampleRamp(WOOD_WALL, 0.38));
    chars.fillRect(x, y + 24, w, 3, sampleRamp(MOLDING, 0.2));
    for (let i = 0; i < 3; i += 1) {
      const pw = Math.floor((w - 16) / 3) - 4;
      const px = x + 8 + i * (pw + 4);
      chars.strokeRect(px, y + 5, pw, 16, sampleRamp(BRASS_HALL, 0.68));
      chars.strokeRect(px + 2, y + 7, pw - 4, 12, sampleRamp(MOLDING, 0.22));
    }
    chars.fillRect(x - 4, y - 2, w + 8, 5, sampleRamp(MOLDING, 0.74));
    chars.fillRect(x - 4, y - 2, w + 8, 1, sampleRamp(BRASS_HALL, 0.96));
    chars.fillRect(x - 1, y + 25, w + 2, 2, sampleRamp(BRASS_HALL, 0.62));
    chars.fillRect(x + 56, y - 8, 4, 6, [186, 230, 253], 180);
    chars.fillRect(x + 114, y - 8, 4, 6, [186, 230, 253], 180);
    for (const mx of [x + 18, x + 74, x + 132]) {
      chars.fillRect(mx - 2, y - 3, 5, 2, sampleRamp(BRASS_HALL, 0.58));
      chars.drawLine(mx, y - 3, mx - 2, y - 10, [148, 163, 184]);
      chars.fillRect(mx - 3, y - 11, 3, 2, [56, 189, 248]);
      emissive.setPx(mx - 2, y - 10, [125, 211, 252], 210);
    }
  } else if (mode === "studio") {
    chars.fillEllipse(x + w / 2, y + 26, w * 0.52, 6, [8, 16, 26], 160, true);
    chars.fillRect(x, y + 2, w, 24, sampleRamp(STUDIO_WOOD, 0.48));
    chars.fillRect(x + 2, y + 4, w - 4, 2, sampleRamp(AQUA_LED, 0.82));
    emissive.fillRect(x + 2, y + 4, w - 4, 2, sampleRamp(AQUA_LED, 0.95), 210);
    for (let sx = x + 6; sx < x + w - 4; sx += 8) {
      chars.fillRect(sx, y + 8, 2, 16, sampleRamp(STUDIO_WOOD, 0.25));
    }
    chars.fillRect(x - 4, y - 2, w + 8, 5, sampleRamp(STUDIO_WOOD, 0.78));
    chars.fillRect(x - 4, y - 2, w + 8, 1, [255, 245, 220]);
    chars.fillRect(x + 56, y - 6, 4, 4, [248, 250, 252]);
    chars.setPx(x + 60, y - 5, [248, 250, 252]);
    chars.fillRect(x + 112, y - 6, 4, 4, [251, 146, 60]);
    chars.setPx(x + 116, y - 5, [251, 146, 60]);
    chars.fillRect(x + w - 20, y - 4, 12, 2, [52, 211, 153]);
    chars.fillRect(x + w - 19, y - 6, 10, 2, [251, 191, 36]);
    for (const mx of [x + 16, x + 72, x + 130]) {
      chars.drawLine(mx, y - 2, mx - 2, y - 10, [203, 213, 225]);
      chars.fillRect(mx - 3, y - 11, 3, 2, [251, 191, 36]);
      emissive.setPx(mx - 2, y - 10, [253, 224, 71], 195);
    }
  } else {
    chars.fillEllipse(x + w / 2, y + 26, w * 0.54, 6, [0, 0, 0], 215, true);
    chars.fillRect(x, y + 2, w, 24, [13, 17, 30]);
    chars.fillRect(x, y + 1, w, 2, [0, 229, 255]);
    emissive.fillRect(x, y + 1, w, 2, [0, 229, 255], 225);
    chars.fillRect(x, y + 23, w, 1, [255, 46, 147]);
    emissive.fillRect(x, y + 23, w, 1, [255, 46, 147], 200);
    for (let sx = x + 14; sx < x + w - 12; sx += 22) {
      chars.drawLine(sx, y + 4, sx + 8, y + 21, [34, 211, 238], 80);
    }
    const px = x + 62;
    const py = y - 16;
    chars.drawLine(px, py - 9, px + 7, py, [0, 229, 255]);
    chars.drawLine(px + 7, py, px, py + 9, [0, 229, 255]);
    chars.drawLine(px, py + 9, px - 7, py, [0, 229, 255]);
    chars.drawLine(px - 7, py, px, py - 9, [0, 229, 255]);
    chars.drawLine(px, py - 9, px, py + 9, [165, 243, 252], 180);
    emissive.drawLine(px, py - 9, px + 7, py, [0, 229, 255], 235);
    emissive.drawLine(px + 7, py, px, py + 9, [0, 229, 255], 235);
    emissive.drawLine(px, py + 9, px - 7, py, [0, 229, 255], 235);
    emissive.drawLine(px - 7, py, px, py - 9, [0, 229, 255], 235);
    emissive.fillEllipse(px, py, 3, 3, [165, 243, 252], 190);
  }
}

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

function drawPottedPlant(surf: PixelSurface, cx: number, footY: number): void {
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

export function createVenueRenderer(venue: VenueTheme): VenueRenderer {
  const bg = new PixelSurface(LOGICAL_W, LOGICAL_H);
  const stage = new PixelSurface(LOGICAL_W, LOGICAL_H);
  const chars = new PixelSurface(LOGICAL_W, LOGICAL_H);
  const emissive = new PixelSurface(LOGICAL_W, LOGICAL_H);
  const fg = new PixelSurface(LOGICAL_W, LOGICAL_H);

  let bgBlurCanvas: HTMLCanvasElement | null = null;

  const motes = Array.from({ length: 48 }, (_, i) => ({
    x: hash2(i, 1, 91) * LOGICAL_W,
    y: 12 + hash2(i, 2, 91) * 195,
    speed: 4 + hash2(i, 3, 91) * 8,
    phase: hash2(i, 4, 91) * Math.PI * 2,
    size: hash2(i, 5, 91) > 0.72 ? 2 : 1,
  }));

  const rain = Array.from({ length: 110 }, (_, i) => ({
    x: hash2(i, 1, 505) * (LOGICAL_W + 80),
    y: hash2(i, 2, 505) * LOGICAL_H,
    speed: 180 + hash2(i, 3, 505) * 140,
    len: 11 + hash2(i, 4, 505) * 16,
    a: 0.14 + hash2(i, 5, 505) * 0.22,
  }));

  const hearts: readonly { x: number; offset: number; col: RGB }[] = Array.from(
    { length: 5 },
    (_, i) => ({
      x: 68 + i * 86 + (i % 2) * 18,
      offset: i * 26,
      col: i % 2 === 0 ? [251, 113, 133] : [251, 191, 36],
    }),
  );

  // Bake static L0 & L1 surfaces once per venue
  if (venue === "hd2d_hall") {
    bg.fillDitherGradV(
      0,
      0,
      LOGICAL_W,
      152,
      makeRamp(["#060710", "#0e0e1c", "#181220", "#221720"]),
    );
    drawWoodPanelWall(bg, 0, 26, 98, 126, WOOD_WALL, MOLDING, 11);
    drawWoodPanelWall(bg, 382, 26, 98, 126, WOOD_WALL, MOLDING, 23);
    drawVelvetCurtain(bg, 96, 22, 288, 130, CURTAIN, null, false);
    drawVelvetCurtain(bg, 96, 22, 44, 130, CURTAIN, BRASS_HALL, false);
    drawVelvetCurtain(bg, 340, 22, 44, 130, CURTAIN, BRASS_HALL, true);

    for (const px of [84, 382]) {
      bg.fillRect(px, 0, 14, 152, sampleRamp(WOOD_WALL, 0.28));
      bg.fillRect(px + 2, 0, 4, 152, sampleRamp(MOLDING, 0.65));
      bg.fillRect(px + 7, 0, 2, 152, sampleRamp(MOLDING, 0.88));
      bg.fillRect(px + 11, 0, 2, 152, sampleRamp(MOLDING, 0.14));
      bg.fillRect(px - 1, 24, 16, 4, sampleRamp(BRASS_HALL, 0.68));
      bg.fillRect(px - 1, 24, 16, 1, sampleRamp(BRASS_HALL, 0.98));
      bg.fillRect(px - 1, 145, 16, 6, sampleRamp(BRASS_HALL, 0.54));
    }
    bg.fillRect(0, 0, LOGICAL_W, 18, sampleRamp(MOLDING, 0.22));
    bg.fillRect(0, 18, LOGICAL_W, 4, sampleRamp(BRASS_HALL, 0.62));
    bg.fillRect(0, 18, LOGICAL_W, 1, sampleRamp(BRASS_HALL, 0.96));
    bg.fillRect(0, 22, LOGICAL_W, 5, sampleRamp(MOLDING, 0.14));
    for (let x = 96; x < 384; x += 1) {
      const nx = (x - 240) / 144;
      const archY = Math.round(24 + (1 - Math.sqrt(Math.max(0, 1 - nx * nx))) * 34);
      bg.fillRect(x, 22, 1, archY - 22, sampleRamp(WOOD_WALL, 0.24));
      bg.setPx(x, archY - 1, sampleRamp(MOLDING, 0.12));
      bg.setPx(x, archY, sampleRamp(BRASS_HALL, 0.94));
      bg.setPx(x, archY + 1, sampleRamp(BRASS_HALL, 0.58));
      bg.setPx(x, archY + 2, sampleRamp(MOLDING, 0.14));
    }
    for (const bx of [0, 398]) {
      bg.fillRect(bx, 68, 82, 5, sampleRamp(MOLDING, 0.55));
      bg.fillRect(bx, 68, 82, 1, sampleRamp(BRASS_HALL, 0.92));
      bg.fillRect(bx, 73, 82, 3, sampleRamp(MOLDING, 0.14));
      for (let rx = bx + 6; rx < bx + 80; rx += 8) {
        bg.fillRect(rx, 58, 2, 10, sampleRamp(BRASS_HALL, 0.5));
        bg.setPx(rx, 58, sampleRamp(BRASS_HALL, 0.9));
      }
      bg.fillRect(bx, 56, 82, 2, sampleRamp(BRASS_HALL, 0.72));
    }
    drawWoodPlankFloor(
      stage,
      0,
      150,
      LOGICAL_W,
      62,
      STAGE_WOOD,
      [
        { x: 128, y: 176, rx: 92, ry: 34, strength: 0.62, tint: [255, 206, 108], tintAlpha: 0.42 },
        { x: 224, y: 180, rx: 48, ry: 24, strength: 0.26, tint: [96, 224, 180], tintAlpha: 0.18 },
        { x: 338, y: 176, rx: 112, ry: 32, strength: 0.36, tint: [120, 188, 255], tintAlpha: 0.26 },
      ],
      42,
    );
    stage.fillRect(0, 210, LOGICAL_W, 3, sampleRamp(BRASS_HALL, 0.88));
    stage.fillRect(0, 210, LOGICAL_W, 1, sampleRamp(BRASS_HALL, 0.98));
    drawWoodPanelWall(stage, 0, 213, LOGICAL_W, 24, WOOD_WALL, MOLDING, 55);
    stage.fillDitherGradV(0, 237, LOGICAL_W, 33, FLOOR_DARK);
    stage.fillDitherGradV(220, 237, 40, 33, CARPET);
    stage.fillRect(220, 237, 1, 33, sampleRamp(BRASS_HALL, 0.78));
    stage.fillRect(259, 237, 1, 33, sampleRamp(BRASS_HALL, 0.78));
    for (const sx of [16, 426]) {
      for (let st = 0; st < 3; st += 1) {
        stage.fillRect(sx, 198 + st * 5, 38, 5, sampleRamp(STAGE_WOOD, 0.34 - st * 0.08));
        stage.fillRect(sx, 198 + st * 5, 38, 1, sampleRamp(BRASS_HALL, 0.62 - st * 0.1));
      }
    }
    bg.commit();
    stage.commit();
    bgBlurCanvas = bakeBlur(bg.canvas, 1.2);
  } else if (venue === "twilight_studio") {
    bg.fillDitherGradV(0, 0, LOGICAL_W, 118, SKY_STUDIO);
    drawPixelCloud(bg, 72, 46, 0.95);
    drawPixelCloud(bg, 148, 62, 0.72);
    drawPixelCloud(bg, 344, 44, 1.0);
    drawPixelCloud(bg, 424, 64, 0.76);
    for (let x = 0; x < LOGICAL_W; x += 1) {
      const hill = Math.round(108 - Math.sin(x * 0.024) * 9 - Math.sin(x * 0.068) * 4);
      bg.fillRect(x, hill, 1, 118 - hill, [34, 58, 86]);
    }
    bg.fillRect(318, 92, 5, 16, [242, 238, 224]);
    bg.fillRect(318, 97, 5, 3, [220, 72, 72]);
    bg.fillRect(317, 90, 7, 3, [255, 224, 120]);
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
      bg.fillRect(tx, ty, tw, th, [22, 40, 66]);
      bg.fillRect(tx, ty, 2, th, [64, 100, 134]);
      for (let wy = ty + 4; wy < 110; wy += 5) {
        for (let wx = tx + 3; wx < tx + tw - 3; wx += 4) {
          if (hash2(wx, wy, 77) > 0.45) {
            bg.fillRect(wx, wy, 2, 2, hash2(wx, wy, 19) > 0.5 ? [255, 224, 130] : [125, 232, 245]);
          }
        }
      }
    }
    for (const mx of [0, 96, 192, 288, 384, 474]) {
      bg.fillRect(mx, 0, 8, 152, [28, 38, 52]);
      bg.fillRect(mx + 1, 0, 2, 152, sampleRamp(STUDIO_WOOD, 0.58));
      bg.fillRect(mx + 5, 0, 1, 152, sampleRamp(AQUA_LED, 0.42));
    }
    bg.fillRect(0, 0, LOGICAL_W, 12, [22, 32, 46]);
    bg.fillRect(0, 12, LOGICAL_W, 3, sampleRamp(BRASS_STUDIO, 0.78));
    bg.fillRect(0, 84, LOGICAL_W, 2, [34, 48, 66]);

    drawWoodPlankFloor(
      stage,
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
    stage.fillRect(0, 209, LOGICAL_W, 3, sampleRamp(AQUA_LED, 0.82));
    stage.fillRect(0, 210, LOGICAL_W, 1, sampleRamp(AQUA_LED, 0.98));
    stage.fillDitherGradV(0, 212, LOGICAL_W, 26, makeRamp(["#163447", "#112838", "#0c1c28"]));
    stage.fillDitherGradV(0, 238, LOGICAL_W, 32, makeRamp(["#0b1824", "#08121c"]));
    bg.commit();
    stage.commit();
    bgBlurCanvas = bakeBlur(bg.canvas, 0.65);
  } else {
    bg.fillDitherGradV(0, 0, LOGICAL_W, 152, SKY_CYBER);
    const farMist: readonly (readonly [number, number, number])[] = [
      [0, 38, 134],
      [58, 46, 146],
      [134, 42, 128],
      [308, 48, 138],
      [372, 42, 144],
      [430, 50, 124],
    ];
    for (const [tx, tw, th] of farMist) {
      bg.fillRect(tx, 150 - th, tw, th, [10, 10, 24]);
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
      bg.fillRect(tx, ty, tw, th, [13, 14, 32]);
      bg.fillRect(tx, ty, 2, th, [0, 165, 200], 92);
      bg.fillRect(tx + tw - 2, ty, 2, th, [220, 42, 125], 88);
      for (let wy = ty + 6; wy < 142; wy += 5) {
        for (let wx = tx + 4; wx < tx + tw - 4; wx += 4) {
          if (hash2(wx, wy, 303) > 0.54) {
            const wc: RGB =
              hash2(wx, wy, 19) > 0.68
                ? [0, 229, 255]
                : hash2(wx, wy, 31) > 0.5
                  ? [255, 62, 156]
                  : [255, 196, 86];
            bg.fillRect(wx, wy, 2, 1, wc, 190);
          }
        }
      }
      if (th > 105) {
        const bc: RGB = tx < 240 ? [255, 46, 147] : [0, 229, 255];
        bg.fillRect(tx + 4, ty + 3, tw - 8, 2, bc);
      }
    }
    for (let x = 24; x < LOGICAL_W; x += 96) {
      bg.fillRect(x, 0, 10, 152, sampleRamp(METAL_WALL, 0.25));
      bg.fillRect(x + 2, 0, 2, 152, sampleRamp(METAL_WALL, 0.68));
      bg.fillRect(x + 8, 0, 1, 152, sampleRamp(NEON_CYAN, 0.48));
    }
    bg.fillRect(0, 0, LOGICAL_W, 14, sampleRamp(METAL_WALL, 0.16));
    bg.fillRect(0, 14, LOGICAL_W, 2, sampleRamp(NEON_CYAN, 0.72));
    bg.drawLine(24, 16, 120, 62, sampleRamp(METAL_WALL, 0.45));
    bg.drawLine(456, 16, 360, 62, sampleRamp(METAL_WALL, 0.45));

    drawWetObsidianFloor(stage, 0, 150, LOGICAL_W, 62, [
      { x: 128, y: 176, rx: 102, ry: 34, tint: [255, 86, 130], tintAlpha: 0.46 },
      { x: 222, y: 178, rx: 52, ry: 24, tint: [16, 240, 190], tintAlpha: 0.3 },
      { x: 338, y: 174, rx: 118, ry: 32, tint: [0, 229, 255], tintAlpha: 0.48 },
      { x: 374, y: 168, rx: 46, ry: 18, tint: [255, 64, 88], tintAlpha: 0.56 },
    ]);
    stage.fillRect(0, 209, LOGICAL_W, 3, sampleRamp(NEON_MAG, 0.88));
    stage.fillRect(0, 210, LOGICAL_W, 1, [255, 220, 245]);
    stage.fillDitherGradV(0, 212, LOGICAL_W, 58, makeRamp(["#090814", "#06050e", "#030308"]));
    bg.commit();
    stage.commit();
    bgBlurCanvas = bakeBlur(bg.canvas, 1.4);
  }

  const jumbotronRect: JumbotronRect =
    venue === "hd2d_hall"
      ? { x: 170, y: 30, w: 140, h: 56, accent: "#fbbf24" }
      : venue === "twilight_studio"
        ? { x: 162, y: 26, w: 156, h: 58, accent: "#22d3ee" }
        : { x: 156, y: 26, w: 168, h: 58, accent: "#00e5ff" };

  return {
    venue,
    render(state: VenueRenderState, t: number): RenderedVenueFrame {
      chars.clear();
      emissive.clear();
      fg.clear();

      const anchors = computeVenueAnchors(state.participants);
      const propMode =
        venue === "hd2d_hall" ? "hall" : venue === "twilight_studio" ? "studio" : "cyber";

      if (venue === "hd2d_hall") {
        for (const sx of [38, 66, 414, 442]) {
          drawWallSconce(chars, emissive, sx, 98, BRASS_HALL, t);
        }
        drawPixelJumbotron(
          chars,
          emissive,
          jumbotronRect.x,
          jumbotronRect.y,
          jumbotronRect.w,
          jumbotronRect.h,
          {
            frameRamp: BRASS_HALL,
            bgCol: [10, 14, 28],
            waveColors: [
              [56, 189, 248],
              [245, 158, 11],
              [16, 185, 129],
            ],
            heatPct: state.heatPct,
            mode: "classic",
            showArtwork: state.isPreview,
          },
          t,
        );
      } else if (venue === "twilight_studio") {
        // Animated twilight bay water
        for (let py = 114; py < 150; py += 1) {
          const wt = (py - 114) / 36;
          for (let px = 0; px < LOGICAL_W; px += 1) {
            if ((px % 96 < 8 && px !== 0) || px >= 474) continue;
            const shimmer =
              Math.sin(px * 0.14 + t * 2.2 + py * 0.5) * 0.12 +
              Math.sin(px * 0.05 - t * 1.4) * 0.08;
            chars.setPx(
              px,
              py,
              sampleRampDither(WATER_RAMP, 0.25 + (1 - wt) * 0.5 + shimmer, px, py),
            );
          }
        }
        for (let py = 116; py < 148; py += 2) {
          const wSpan = 10 + Math.floor(((py - 116) / 32) * 28);
          const shift = Math.round(Math.sin(t * 2.6 + py * 0.7) * 4);
          chars.fillRect(240 - Math.floor(wSpan / 2) + shift, py, wSpan, 1, [255, 224, 150], 175);
          emissive.fillRect(240 - Math.floor(wSpan / 2) + shift, py, wSpan, 1, [255, 210, 110], 75);
        }
        emissive.fillEllipse(320, 91, 6, 4, [255, 228, 128], 180, true);
        drawPottedPlant(chars, 32, 186);
        drawPottedPlant(chars, 450, 186);

        const bx = 136 + Math.round(Math.sin(t * 0.35) * 18);
        chars.fillRect(bx, 126, 14, 3, [242, 240, 232]);
        chars.fillRect(bx + 3, 123, 8, 3, [235, 92, 88]);
        chars.fillRect(bx + 5, 124, 2, 1, [255, 230, 130]);
        chars.fillRect(bx + 8, 124, 2, 1, [255, 230, 130]);
        emissive.setPx(bx + 1, 125, [255, 220, 110], 180);
        emissive.fillRect(0, 209, LOGICAL_W, 3, sampleRamp(AQUA_LED, 0.85), 145);

        drawPixelJumbotron(
          chars,
          emissive,
          jumbotronRect.x,
          jumbotronRect.y,
          jumbotronRect.w,
          jumbotronRect.h,
          {
            frameRamp: BRASS_STUDIO,
            bgCol: [14, 24, 38],
            waveColors: [
              [34, 211, 238],
              [251, 191, 36],
              [52, 211, 153],
            ],
            heatPct: state.heatPct,
            mode: "studio",
            showArtwork: state.isPreview,
          },
          t,
        );
      } else {
        if (Math.sin(t * 3.5) > -0.2) {
          const beacons: readonly (readonly [number, number])[] = [
            [56, 30],
            [131, 20],
            [343, 18],
            [417, 26],
          ];
          for (const [bx, by] of beacons) {
            chars.fillRect(bx, by, 2, 2, [255, 64, 96]);
            emissive.fillEllipse(bx, by, 3, 3, [255, 46, 92], 210);
          }
        }
        emissive.fillRect(0, 14, LOGICAL_W, 2, [0, 229, 255], 130);
        emissive.fillRect(0, 209, LOGICAL_W, 3, [255, 46, 147], 165);
        drawPixelJumbotron(
          chars,
          emissive,
          jumbotronRect.x,
          jumbotronRect.y,
          jumbotronRect.w,
          jumbotronRect.h,
          {
            frameRamp: NEON_CYAN,
            bgCol: [8, 10, 24],
            waveColors: [
              [0, 229, 255],
              [255, 46, 147],
              [255, 196, 66],
            ],
            heatPct: state.heatPct,
            mode: "cyber_clean",
            showArtwork: state.isPreview,
          },
          t,
        );
      }

      // Ground contact shadows for standing positions
      chars.fillEllipse(128, 192, 16, 4, [6, 5, 10], 175, true);
      chars.fillEllipse(222, 192, 14, 4, [6, 5, 10], 160, true);

      // Render seated panelists first so desk overlaps cleanly
      for (const anchor of anchors) {
        if (anchor.variant === "keynote" || anchor.variant === "moderator") continue;
        const actionState = state.characterStates[anchor.participant.id] ?? "listening";
        const hop = state.hopOffsets?.[anchor.participant.id] ?? 0;
        const { sprite, emissive: se } = getCharacterSprite(
          anchor.variant,
          venue,
          actionState,
          t,
          state.isPreview,
        );
        chars.blit(sprite, anchor.blitX, anchor.blitY + hop);
        emissive.blit(se, anchor.blitX, anchor.blitY + hop);
      }

      drawDesk(chars, emissive, propMode);

      // Rebuttal FX / spark bursts
      if (state.isPreview || state.rebuttalActive) {
        if (venue === "cyber_neon") {
          drawRebuttalArc(chars, emissive, 372, 149, 294, 148, t);
        } else if (venue === "hd2d_hall") {
          const spX = 408;
          const spY = 136 + Math.round(Math.sin(t * 5) * 1);
          const spLen = 3 + Math.round(Math.abs(Math.sin(t * 6.5)) * 2);
          chars.drawLine(spX - spLen, spY, spX + spLen, spY, [255, 190, 92]);
          chars.drawLine(spX, spY - spLen, spX, spY + spLen, [255, 110, 92]);
          chars.setPx(spX, spY, [255, 250, 230]);
          emissive.fillEllipse(spX, spY, spLen + 2, spLen + 2, [255, 130, 72], 210);
        } else {
          for (let i = 0; i < 6; i += 1) {
            const ang = (i / 6) * Math.PI * 2 + t * 2.4;
            const dist = 5 + ((t * 12 + i * 3) % 8);
            const px = Math.round(408 + Math.cos(ang) * dist);
            const py = Math.round(136 + Math.sin(ang) * dist);
            chars.fillRect(px, py, 2, 2, i % 2 === 0 ? [251, 113, 133] : [253, 224, 71]);
            emissive.fillRect(px, py, 2, 2, [255, 190, 90], 200);
          }
        }
      }

      // Standing moderator & keynote speaker
      for (const anchor of anchors) {
        if (anchor.variant !== "keynote" && anchor.variant !== "moderator") continue;
        const actionState = state.characterStates[anchor.participant.id] ?? "listening";
        const hop = state.hopOffsets?.[anchor.participant.id] ?? 0;
        const { sprite, emissive: se } = getCharacterSprite(
          anchor.variant,
          venue,
          actionState,
          t,
          state.isPreview,
        );
        chars.blit(sprite, anchor.blitX, anchor.blitY + hop);
        emissive.blit(se, anchor.blitX, anchor.blitY + hop);
      }

      drawHallProps(chars, emissive, propMode);

      // Theater seat-backed audience silhouettes
      if (venue === "hd2d_hall") {
        const row1 = [34, 72, 110, 148, 186, 294, 332, 370, 408, 446];
        const row2 = [16, 54, 92, 130, 168, 204, 276, 312, 350, 388, 426, 464];
        row1.forEach((ax, i) => {
          const arcY = Math.round(226 + ((ax - 240) / 240) ** 2 * 5);
          drawAudienceSilhouette(
            fg,
            emissive,
            ax,
            arcY,
            [22, 15, 24],
            [210, 146, 80],
            [56, 18, 26],
            i,
            state.audienceClapping && i % 2 === 0,
            t,
          );
        });
        row2.forEach((ax, i) => {
          const arcY = Math.round(244 + ((ax - 240) / 240) ** 2 * 6);
          drawAudienceSilhouette(
            fg,
            emissive,
            ax,
            arcY,
            [12, 9, 15],
            [126, 84, 52],
            [34, 12, 18],
            i + 2,
            state.audienceClapping || i === 4 || i === 8,
            t,
          );
        });
        for (let i = 0; i < 6; i += 1) {
          const mx = Math.round(motes[i].x);
          const my = Math.round(256 - ((t * 14 + i * 38) % 108));
          chars.setPx(mx, my, [255, 246, 200]);
          chars.setPx(mx - 1, my, [245, 188, 72]);
          chars.setPx(mx + 1, my, [245, 188, 72]);
          chars.setPx(mx, my - 1, [245, 188, 72]);
          chars.setPx(mx, my + 1, [245, 188, 72]);
          emissive.fillEllipse(mx, my, 3, 3, [255, 204, 92], 195);
        }
      } else if (venue === "twilight_studio") {
        const row1 = [36, 78, 120, 162, 318, 360, 402, 444];
        const row2 = [18, 60, 102, 144, 186, 294, 336, 378, 420, 462];
        row1.forEach((ax, i) => {
          drawAudienceSilhouette(
            fg,
            emissive,
            ax,
            228,
            [20, 32, 46],
            [88, 220, 232],
            [16, 48, 62],
            i,
            state.audienceClapping || i === 1 || i === 5 || i === 6,
            t,
          );
        });
        row2.forEach((ax, i) => {
          drawAudienceSilhouette(
            fg,
            emissive,
            ax,
            246,
            [12, 20, 32],
            [251, 191, 96],
            [12, 32, 44],
            i + 1,
            state.audienceClapping || i === 2 || i === 7,
            t,
          );
        });
      } else {
        const row1 = [34, 76, 118, 160, 320, 362, 404, 446];
        const row2 = [18, 58, 98, 138, 178, 302, 342, 382, 422, 462];
        row1.forEach((ax, i) => {
          const rim: RGB = i < 4 ? [255, 62, 156] : [0, 229, 255];
          drawAudienceSilhouette(
            fg,
            emissive,
            ax,
            228,
            [8, 8, 18],
            rim,
            [14, 14, 28],
            i,
            state.audienceClapping && i % 2 === 1,
            t,
          );
        });
        row2.forEach((ax, i) => {
          const rim: RGB = i < 5 ? [255, 168, 72] : [168, 85, 247];
          drawAudienceSilhouette(
            fg,
            emissive,
            ax,
            246,
            [4, 4, 10],
            rim,
            [8, 8, 18],
            i + 1,
            state.audienceClapping,
            t,
          );
        });
      }

      if (venue === "twilight_studio" || state.upvoteBurst) {
        for (const h of hearts) {
          const speed = state.upvoteBurst ? 28 : 18;
          const hy = Math.round(252 - ((t * speed + h.offset) % 116));
          const hx = Math.round(h.x + Math.sin(t * 2.5 + h.offset) * 4);
          drawPixelHeart(chars, emissive, hx, hy, h.col);
        }
      }

      chars.commit();
      emissive.commit();
      fg.commit();

      const scene: Hd2dSceneFrame =
        venue === "hd2d_hall"
          ? {
              bgCanvas: bg.canvas,
              bgBlurCanvas,
              stageCanvas: stage.canvas,
              charCanvas: chars.canvas,
              emissiveCanvas: emissive.canvas,
              fgCanvas: fg.canvas,
              dofTop: 1.2,
              dofTopAlpha: 0.3,
              dofBottom: 1.1,
              dofBottomAlpha: 0.38,
              reflectY: 194,
              reflectH: 18,
              reflectStrength: 0.32,
              reflectRipple: 0.9,
              bloomTightRadius: 3.5,
              bloomTightAlpha: 0.62,
              bloomWideRadius: 9,
              bloomWideAlpha: 0.4,
              godRays: [
                {
                  x0: 76,
                  y0: 0,
                  w0: 38,
                  x1: 128,
                  y1: 192,
                  w1: 144,
                  rgb: [255, 208, 118],
                  alpha: 0.28,
                },
                {
                  x0: 404,
                  y0: 0,
                  w0: 32,
                  x1: 338,
                  y1: 190,
                  w1: 142,
                  rgb: [110, 180, 255],
                  alpha: 0.14,
                },
                {
                  x0: 240,
                  y0: 0,
                  w0: 28,
                  x1: 222,
                  y1: 192,
                  w1: 82,
                  rgb: [255, 224, 150],
                  alpha: 0.11,
                },
              ],
              gradeTint: "rgba(255, 195, 120, 0.08)",
              gradeBlend: "soft-light",
              vigColor: "8, 5, 10",
              vigAlpha: 0.64,
              fxCallback(ctx, _w, _h, sx, sy, now, tier: PerfQualityTier) {
                ctx.save();
                ctx.globalCompositeOperation = "lighter";
                const count = tier === "reduced" ? Math.floor(motes.length / 2) : motes.length;
                for (let i = 0; i < count; i += 1) {
                  const m = motes[i];
                  const x = (m.x + Math.sin(now * 0.7 + m.phase) * 9) * sx;
                  const y = ((((m.y - now * m.speed) % 190) + 190) % 190) * sy;
                  const a = 0.28 + 0.36 * Math.sin(now * 2.1 + m.phase);
                  ctx.fillStyle = `rgba(255, 220, 138, ${a.toFixed(2)})`;
                  ctx.fillRect(
                    Math.round(x),
                    Math.round(y),
                    m.size * sx * 0.85,
                    m.size * sy * 0.85,
                  );
                }
                ctx.restore();
              },
            }
          : venue === "twilight_studio"
            ? {
                bgCanvas: bg.canvas,
                bgBlurCanvas,
                stageCanvas: stage.canvas,
                charCanvas: chars.canvas,
                emissiveCanvas: emissive.canvas,
                fgCanvas: fg.canvas,
                dofTop: 0.65,
                dofTopAlpha: 0.2,
                dofBottom: 0.85,
                dofBottomAlpha: 0.28,
                reflectY: 194,
                reflectH: 18,
                reflectStrength: 0.26,
                reflectRipple: 1.1,
                bloomTightRadius: 3.5,
                bloomTightAlpha: 0.54,
                bloomWideRadius: 8,
                bloomWideAlpha: 0.32,
                godRays: [
                  {
                    x0: 84,
                    y0: 0,
                    w0: 36,
                    x1: 128,
                    y1: 192,
                    w1: 136,
                    rgb: [255, 224, 132],
                    alpha: 0.24,
                  },
                  {
                    x0: 410,
                    y0: 0,
                    w0: 30,
                    x1: 338,
                    y1: 192,
                    w1: 134,
                    rgb: [34, 211, 238],
                    alpha: 0.16,
                  },
                ],
                gradeTint: "rgba(34, 211, 238, 0.05)",
                gradeBlend: "soft-light",
                vigColor: "8, 18, 30",
                vigAlpha: 0.38,
                fxCallback(ctx, _w, _h, sx, sy, now, tier: PerfQualityTier) {
                  ctx.save();
                  ctx.globalCompositeOperation = "lighter";
                  const count = tier === "reduced" ? 12 : 24;
                  for (let i = 0; i < count; i += 1) {
                    const x = ((i * 53 + Math.sin(now * 0.9 + i) * 14) % LOGICAL_W) * sx;
                    const y = ((((i * 29 - now * 10) % 210) + 210) % 210) * sy;
                    ctx.fillStyle =
                      i % 2 === 0 ? "rgba(253, 224, 71, 0.36)" : "rgba(103, 232, 249, 0.36)";
                    ctx.fillRect(Math.round(x), Math.round(y), 2.5, 2.5);
                  }
                  ctx.restore();
                },
              }
            : {
                bgCanvas: bg.canvas,
                bgBlurCanvas,
                stageCanvas: stage.canvas,
                charCanvas: chars.canvas,
                emissiveCanvas: emissive.canvas,
                fgCanvas: fg.canvas,
                dofTop: 1.4,
                dofTopAlpha: 0.34,
                dofBottom: 1.1,
                dofBottomAlpha: 0.38,
                reflectY: 194,
                reflectH: 18,
                reflectStrength: 0.48,
                reflectRipple: 2.0,
                bloomTightRadius: 4.5,
                bloomTightAlpha: 0.72,
                bloomWideRadius: 12,
                bloomWideAlpha: 0.48,
                godRays: [
                  {
                    x0: 66,
                    y0: 0,
                    w0: 34,
                    x1: 128,
                    y1: 196,
                    w1: 142,
                    rgb: [255, 88, 148],
                    alpha: 0.28,
                  },
                  {
                    x0: 414,
                    y0: 0,
                    w0: 34,
                    x1: 338,
                    y1: 196,
                    w1: 148,
                    rgb: [0, 229, 255],
                    alpha: 0.24,
                  },
                  {
                    x0: 240,
                    y0: 0,
                    w0: 24,
                    x1: 222,
                    y1: 196,
                    w1: 72,
                    rgb: [16, 255, 192],
                    alpha: 0.14,
                  },
                ],
                gradeTint: "rgba(255, 46, 147, 0.05)",
                gradeBlend: "screen",
                vigColor: "4, 3, 12",
                vigAlpha: 0.68,
                fxCallback(ctx, _w, _h, sx, sy, now, tier: PerfQualityTier) {
                  ctx.save();
                  ctx.lineWidth = 1.2;
                  const count = tier === "reduced" ? Math.floor(rain.length / 2) : rain.length;
                  for (let i = 0; i < count; i += 1) {
                    const r = rain[i];
                    const rx =
                      ((((r.x - now * r.speed * 0.22) % (LOGICAL_W + 80)) + (LOGICAL_W + 80)) %
                        (LOGICAL_W + 80)) -
                      40;
                    const ry = ((r.y + now * r.speed) % (LOGICAL_H + 30)) - 20;
                    ctx.strokeStyle = `rgba(165, 243, 252, ${r.a.toFixed(2)})`;
                    ctx.beginPath();
                    ctx.moveTo(rx * sx, ry * sy);
                    ctx.lineTo((rx - r.len * 0.22) * sx, (ry + r.len) * sy);
                    ctx.stroke();
                  }
                  for (let i = 0; i < 6; i += 1) {
                    const phase = (now * 1.4 + i * 0.37) % 1;
                    const rx = (52 + i * 68) * sx;
                    const ry = (182 + (i % 2) * 14) * sy;
                    ctx.strokeStyle = `rgba(125, 211, 252, ${((1 - phase) * 0.35).toFixed(2)})`;
                    ctx.beginPath();
                    ctx.ellipse(rx, ry, phase * 18, phase * 4.5, 0, 0, Math.PI * 2);
                    ctx.stroke();
                  }
                  if (state.isPreview || state.rebuttalActive) {
                    ctx.globalCompositeOperation = "lighter";
                    const sparks = tier === "reduced" ? 8 : 16;
                    for (let i = 0; i < sparks; i += 1) {
                      const ex =
                        (335 + (hash2(i, 1, 909) - 0.5) * 90 + Math.sin(now * 3 + i) * 6) * sx;
                      const ey = (164 - ((now * 26 + i * 11) % 72)) * sy;
                      ctx.fillStyle =
                        i % 2 === 0 ? "rgba(255, 88, 100, 0.72)" : "rgba(255, 210, 100, 0.7)";
                      ctx.fillRect(Math.round(ex), Math.round(ey), 2.5, 2.5);
                    }
                  }
                  ctx.restore();
                },
              };

      return { scene, anchors, jumbotronRect };
    },
  };
}
