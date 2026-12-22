// 촛불과 벨벳의 정통 대강당.

import { drawVelvetCurtain, drawWoodPanelWall, drawWoodPlankFloor } from "../raster/materials";
import { hash2, LOGICAL_W, makeRamp, sampleRamp } from "../raster/surface";
import { drawFlameTip, drawSconce } from "./props";
import { type AudienceMember, type Venue, wrap } from "./venue";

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

const SCONCES = [38, 66, 414, 442];
const MOTES = Array.from({ length: 48 }, (_, i) => ({
  x: hash2(i, 1, 91) * LOGICAL_W,
  y: 12 + hash2(i, 2, 91) * 195,
  speed: 4 + hash2(i, 3, 91) * 8,
  phase: hash2(i, 4, 91) * Math.PI * 2,
  size: hash2(i, 5, 91) > 0.72 ? 2 : 1,
}));

const arc = (x: number, y: number, bend: number) => Math.round(y + ((x - 240) / 240) ** 2 * bend);
const AUDIENCE: AudienceMember[] = [
  ...[34, 72, 110, 148, 186, 294, 332, 370, 408, 446].map(
    (x, i): AudienceMember => ({
      x,
      y: arc(x, 226, 5),
      base: [22, 15, 24],
      rim: [210, 146, 80],
      seat: [56, 18, 26],
      variant: i,
      claps: i % 2 === 0 ? "on_applause" : "never",
    }),
  ),
  ...[16, 54, 92, 130, 168, 204, 276, 312, 350, 388, 426, 464].map(
    (x, i): AudienceMember => ({
      x,
      y: arc(x, 244, 6),
      base: [12, 9, 15],
      rim: [126, 84, 52],
      seat: [34, 12, 18],
      variant: i + 2,
      claps: i === 4 || i === 8 ? "always" : "on_applause",
    }),
  ),
];

export const HALL: Venue = {
  id: "hd2d_hall",
  look: {
    dofTopRadius: 1.2,
    dofTopAlpha: 0.3,
    dofBottomRadius: 1.1,
    dofBottomAlpha: 0.38,
    reflectStrength: 0.32,
    reflectRipple: 0.9,
    bloomTightRadius: 3.5,
    bloomTightAlpha: 0.62,
    bloomWideRadius: 9,
    bloomWideAlpha: 0.4,
    keyLight: { x0: 76, y0: 0, w0: 38, w1: 144, rgb: [255, 208, 118], alpha: 0.28 },
    fillLights: [
      { x0: 404, y0: 0, w0: 32, x1: 338, y1: 190, w1: 142, rgb: [110, 180, 255], alpha: 0.14 },
      { x0: 240, y0: 0, w0: 28, x1: 222, y1: 192, w1: 82, rgb: [255, 224, 150], alpha: 0.11 },
    ],
    gradeTint: "rgba(255, 195, 120, 0.08)",
    gradeBlend: "soft-light",
    vigColor: "8, 5, 10",
    vigAlpha: 0.64,
  },
  screen: {
    x: 170,
    y: 30,
    w: 140,
    h: 56,
    accent: "#fbbf24",
    frame: BRASS_HALL,
    background: [10, 14, 28],
    wave: [
      [56, 189, 248],
      [245, 158, 11],
      [16, 185, 129],
    ],
    mode: "classic",
  },
  audience: AUDIENCE,
  bakeSet(backdrop, floor) {
    backdrop.fillDitherGradV(
      0,
      0,
      LOGICAL_W,
      152,
      makeRamp(["#060710", "#0e0e1c", "#181220", "#221720"]),
    );
    drawWoodPanelWall(backdrop, 0, 26, 98, 126, WOOD_WALL, MOLDING, 11);
    drawWoodPanelWall(backdrop, 382, 26, 98, 126, WOOD_WALL, MOLDING, 23);
    drawVelvetCurtain(backdrop, 96, 22, 288, 130, CURTAIN, null, false);
    drawVelvetCurtain(backdrop, 96, 22, 44, 130, CURTAIN, BRASS_HALL, false);
    drawVelvetCurtain(backdrop, 340, 22, 44, 130, CURTAIN, BRASS_HALL, true);

    for (const px of [84, 382]) {
      backdrop.fillRect(px, 0, 14, 152, sampleRamp(WOOD_WALL, 0.28));
      backdrop.fillRect(px + 2, 0, 4, 152, sampleRamp(MOLDING, 0.65));
      backdrop.fillRect(px + 7, 0, 2, 152, sampleRamp(MOLDING, 0.88));
      backdrop.fillRect(px + 11, 0, 2, 152, sampleRamp(MOLDING, 0.14));
      backdrop.fillRect(px - 1, 24, 16, 4, sampleRamp(BRASS_HALL, 0.68));
      backdrop.fillRect(px - 1, 24, 16, 1, sampleRamp(BRASS_HALL, 0.98));
      backdrop.fillRect(px - 1, 145, 16, 6, sampleRamp(BRASS_HALL, 0.54));
    }
    backdrop.fillRect(0, 0, LOGICAL_W, 18, sampleRamp(MOLDING, 0.22));
    backdrop.fillRect(0, 18, LOGICAL_W, 4, sampleRamp(BRASS_HALL, 0.62));
    backdrop.fillRect(0, 18, LOGICAL_W, 1, sampleRamp(BRASS_HALL, 0.96));
    backdrop.fillRect(0, 22, LOGICAL_W, 5, sampleRamp(MOLDING, 0.14));
    for (let x = 96; x < 384; x += 1) {
      const nx = (x - 240) / 144;
      const archY = Math.round(24 + (1 - Math.sqrt(Math.max(0, 1 - nx * nx))) * 34);
      backdrop.fillRect(x, 22, 1, archY - 22, sampleRamp(WOOD_WALL, 0.24));
      backdrop.setPx(x, archY - 1, sampleRamp(MOLDING, 0.12));
      backdrop.setPx(x, archY, sampleRamp(BRASS_HALL, 0.94));
      backdrop.setPx(x, archY + 1, sampleRamp(BRASS_HALL, 0.58));
      backdrop.setPx(x, archY + 2, sampleRamp(MOLDING, 0.14));
    }
    for (const bx of [0, 398]) {
      backdrop.fillRect(bx, 68, 82, 5, sampleRamp(MOLDING, 0.55));
      backdrop.fillRect(bx, 68, 82, 1, sampleRamp(BRASS_HALL, 0.92));
      backdrop.fillRect(bx, 73, 82, 3, sampleRamp(MOLDING, 0.14));
      for (let rx = bx + 6; rx < bx + 80; rx += 8) {
        backdrop.fillRect(rx, 58, 2, 10, sampleRamp(BRASS_HALL, 0.5));
        backdrop.setPx(rx, 58, sampleRamp(BRASS_HALL, 0.9));
      }
      backdrop.fillRect(bx, 56, 82, 2, sampleRamp(BRASS_HALL, 0.72));
    }
    drawWoodPlankFloor(
      floor,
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
    floor.fillRect(0, 210, LOGICAL_W, 3, sampleRamp(BRASS_HALL, 0.88));
    floor.fillRect(0, 210, LOGICAL_W, 1, sampleRamp(BRASS_HALL, 0.98));
    drawWoodPanelWall(floor, 0, 213, LOGICAL_W, 24, WOOD_WALL, MOLDING, 55);
    floor.fillDitherGradV(0, 237, LOGICAL_W, 33, FLOOR_DARK);
    floor.fillDitherGradV(220, 237, 40, 33, CARPET);
    floor.fillRect(220, 237, 1, 33, sampleRamp(BRASS_HALL, 0.78));
    floor.fillRect(259, 237, 1, 33, sampleRamp(BRASS_HALL, 0.78));
    for (const sx of [16, 426]) {
      for (let st = 0; st < 3; st += 1) {
        floor.fillRect(sx, 198 + st * 5, 38, 5, sampleRamp(STAGE_WOOD, 0.34 - st * 0.08));
        floor.fillRect(sx, 198 + st * 5, 38, 1, sampleRamp(BRASS_HALL, 0.62 - st * 0.1));
      }
    }
  },
  bakePodium(body, glow) {
    const px = 128;
    const py = 162;
    body.fillEllipse(px, py + 32, 24, 5, [8, 5, 10], 175, true);
    body.fillRect(px - 14, py, 28, 30, sampleRamp(WOOD_WALL, 0.48));
    body.fillRect(px - 12, py + 2, 24, 26, sampleRamp(WOOD_WALL, 0.24));
    body.strokeRect(px - 10, py + 4, 20, 22, sampleRamp(BRASS_HALL, 0.72));
    body.drawLine(px, py + 9, px + 5, py + 15, sampleRamp(BRASS_HALL, 0.96));
    body.drawLine(px + 5, py + 15, px, py + 21, sampleRamp(BRASS_HALL, 0.96));
    body.drawLine(px, py + 21, px - 5, py + 15, sampleRamp(BRASS_HALL, 0.96));
    body.drawLine(px - 5, py + 15, px, py + 9, sampleRamp(BRASS_HALL, 0.96));
    body.fillRect(px - 17, py - 3, 34, 5, sampleRamp(MOLDING, 0.72));
    body.fillRect(px - 17, py - 3, 34, 1, sampleRamp(BRASS_HALL, 0.98));
    body.fillRect(px - 17, py + 28, 34, 4, sampleRamp(MOLDING, 0.35));
    body.drawLine(px + 9, py - 3, px + 6, py - 10, [148, 163, 184]);
    body.fillRect(px + 4, py - 11, 3, 2, [245, 200, 90]);
    glow.setPx(px + 5, py - 10, [255, 225, 130], 220);
  },
  bakeDesk(body, glow) {
    const x = 250;
    const y = 164;
    const w = 176;
    body.fillEllipse(x + w / 2, y + 26, w * 0.52, 6, [8, 5, 10], 185, true);
    body.fillRect(x, y + 2, w, 24, sampleRamp(WOOD_WALL, 0.38));
    body.fillRect(x, y + 24, w, 3, sampleRamp(MOLDING, 0.2));
    for (let i = 0; i < 3; i += 1) {
      const pw = Math.floor((w - 16) / 3) - 4;
      const px = x + 8 + i * (pw + 4);
      body.strokeRect(px, y + 5, pw, 16, sampleRamp(BRASS_HALL, 0.68));
      body.strokeRect(px + 2, y + 7, pw - 4, 12, sampleRamp(MOLDING, 0.22));
    }
    body.fillRect(x - 4, y - 2, w + 8, 5, sampleRamp(MOLDING, 0.74));
    body.fillRect(x - 4, y - 2, w + 8, 1, sampleRamp(BRASS_HALL, 0.96));
    body.fillRect(x - 1, y + 25, w + 2, 2, sampleRamp(BRASS_HALL, 0.62));
    body.fillRect(x + 56, y - 8, 4, 6, [186, 230, 253], 180);
    body.fillRect(x + 114, y - 8, 4, 6, [186, 230, 253], 180);
    for (const mx of [x + 18, x + 74, x + 132]) {
      body.fillRect(mx - 2, y - 3, 5, 2, sampleRamp(BRASS_HALL, 0.58));
      body.drawLine(mx, y - 3, mx - 2, y - 10, [148, 163, 184]);
      body.fillRect(mx - 3, y - 11, 3, 2, [56, 189, 248]);
      glow.setPx(mx - 2, y - 10, [125, 211, 252], 210);
    }
  },
  bakeProps(body, glow) {
    for (const x of SCONCES) drawSconce(body, glow, x, 98, BRASS_HALL);
  },
  liveProps(body, _glow, t) {
    for (const x of SCONCES) drawFlameTip(body, x, 98, t);
  },
  liveForeground(body, glow, t) {
    for (let i = 0; i < 6; i += 1) {
      const x = Math.round(MOTES[i].x);
      const y = Math.round(256 - ((t * 14 + i * 38) % 108));
      body.fillRect(x - 1, y, 3, 1, [245, 188, 72]);
      body.fillRect(x, y - 1, 1, 3, [245, 188, 72]);
      body.setPx(x, y, [255, 246, 200]);
      glow.fillEllipse(x, y, 3, 3, [255, 204, 92], 195);
    }
  },
  drawAir(ctx, scale, t, density) {
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = "rgb(255, 220, 138)";
    for (let i = 0; i < MOTES.length * density; i += 1) {
      const m = MOTES[i];
      ctx.globalAlpha = Math.max(0, 0.28 + 0.36 * Math.sin(t * 2.1 + m.phase));
      const size = m.size * scale * 0.85;
      ctx.fillRect(
        Math.round((m.x + Math.sin(t * 0.7 + m.phase) * 9) * scale),
        Math.round(wrap(m.y - t * m.speed, 190) * scale),
        size,
        size,
      );
    }
  },
};
