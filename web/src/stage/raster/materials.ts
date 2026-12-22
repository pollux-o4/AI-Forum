// 장소 전략이 함께 쓰는 재질 화가(벨벳·목재).
import {
  clamp,
  hash2,
  type LightPool,
  type PixelSurface,
  type RGB,
  sampleRamp,
  sampleRampDither,
} from "./surface";

export function drawVelvetCurtain(
  surf: PixelSurface,
  x: number,
  y: number,
  w: number,
  h: number,
  ramp: readonly RGB[],
  trimRamp: readonly RGB[] | null,
  flip = false,
): void {
  for (let py = 0; py < h; py += 1) {
    const vNorm = py / Math.max(1, h - 1);
    const sway = Math.sin(vNorm * 3.1) * 1.4;
    for (let px = 0; px < w; px += 1) {
      const u = flip ? 1 - px / Math.max(1, w - 1) : px / Math.max(1, w - 1);
      const foldFreq = 6.2 * Math.PI * u + sway * 0.25;
      const fold = 0.5 + 0.5 * Math.sin(foldFreq);
      const ridge = fold ** 1.35;
      const lighting = clamp(0.18 + ridge * 0.72 - vNorm * 0.24 + (1 - u) * 0.12, 0, 1);
      surf.setPx(x + px, y + py, sampleRampDither(ramp, lighting, x + px, y + py), 255);
    }
  }
  if (trimRamp) {
    const edgeX = flip ? x : x + w - 3;
    for (let py = 0; py < h; py += 1) {
      const shimmer = (py & 3) === 0 ? 0.95 : (py & 1) === 0 ? 0.65 : 0.35;
      surf.setPx(edgeX, y + py, sampleRamp(trimRamp, shimmer * 0.7), 255);
      surf.setPx(edgeX + 1, y + py, sampleRamp(trimRamp, shimmer), 255);
      surf.setPx(edgeX + 2, y + py, sampleRamp(trimRamp, shimmer * 0.4), 255);
    }
    for (let px = 0; px < w; px += 1) {
      const pattern = (px & 3) === 0 ? 0.92 : (px & 1) === 0 ? 0.55 : 0.25;
      surf.setPx(x + px, y + h - 3, sampleRamp(trimRamp, pattern * 0.6), 255);
      surf.setPx(x + px, y + h - 2, sampleRamp(trimRamp, pattern), 255);
      surf.setPx(x + px, y + h - 1, sampleRamp(trimRamp, 0.15), 255);
      if (px % 6 === 2 && h > 16) {
        surf.setPx(x + px, y + h, sampleRamp(trimRamp, 0.8), 255);
        surf.setPx(x + px, y + h + 1, sampleRamp(trimRamp, 0.45), 255);
      }
    }
  }
}

export function drawWoodPanelWall(
  surf: PixelSurface,
  x: number,
  y: number,
  w: number,
  h: number,
  ramp: readonly RGB[],
  moldingRamp: readonly RGB[],
  seed = 7,
): void {
  for (let py = 0; py < h; py += 1) {
    for (let px = 0; px < w; px += 1) {
      const grain =
        Math.sin((py + hash2(px >> 2, 0, seed) * 3) * 0.55) * 0.08 +
        (hash2(px, py, seed) - 0.5) * 0.07;
      const vShade = 1 - (py / Math.max(1, h - 1)) * 0.35;
      const t = clamp(0.45 * vShade + grain, 0, 1);
      surf.setPx(x + px, y + py, sampleRampDither(ramp, t, x + px, y + py), 255);
    }
  }
  const panelW = 24;
  const cols = Math.floor((w - 6) / panelW);
  const marginX = Math.floor((w - cols * panelW) / 2);
  for (let c = 0; c < cols; c += 1) {
    const px = x + marginX + c * panelW + 2;
    const pw = panelW - 4;
    const py = y + 6;
    const ph = Math.max(8, h - 12);
    surf.strokeRect(px, py, pw, ph, sampleRamp(moldingRamp, 0.2), 255);
    surf.fillRect(px + 1, py + 1, pw - 2, 1, sampleRamp(moldingRamp, 0.1), 255);
    surf.fillRect(px + 1, py + ph - 2, pw - 2, 1, sampleRamp(moldingRamp, 0.78), 255);
    surf.fillRect(px + pw - 2, py + 1, 1, ph - 2, sampleRamp(moldingRamp, 0.7), 255);
    surf.fillRect(px + 1, py + 1, 1, ph - 2, sampleRamp(moldingRamp, 0.12), 255);
    if (pw > 10 && ph > 12) {
      surf.strokeRect(px + 3, py + 3, pw - 6, ph - 6, sampleRamp(moldingRamp, 0.55), 255);
      surf.strokeRect(px + 4, py + 4, pw - 8, ph - 8, sampleRamp(moldingRamp, 0.25), 255);
    }
  }
}

export function drawWoodPlankFloor(
  surf: PixelSurface,
  x: number,
  y: number,
  w: number,
  h: number,
  ramp: readonly RGB[],
  lightPools: readonly LightPool[] = [],
  seed = 42,
): void {
  const cx = x + w / 2;
  for (let py = 0; py < h; py += 1) {
    const rowT = py / Math.max(1, h - 1);
    const rowIdx = Math.floor(py / 6);
    const isSeamH = py % 6 === 0;
    const perspScale = 0.62 + rowT * 0.68;

    for (let px = 0; px < w; px += 1) {
      const worldX = (px - cx) / perspScale;
      const seamOffset = (rowIdx % 2) * 23 + (rowIdx % 3) * 11;
      const plankIdx = Math.floor((worldX + seamOffset + 1000) / 36);
      const localX = (((worldX + seamOffset + 1000) % 36) + 36) % 36;
      const isSeamV = localX < 1.1;

      const boardTone = (hash2(plankIdx, rowIdx, seed) - 0.5) * 0.16;
      const grain = Math.sin(localX * 0.45 + rowIdx * 2.1 + py * 0.25) * 0.05;
      const depthDark = (1 - rowT) * 0.14;
      let lit = 0.36 + boardTone + grain - depthDark;

      for (const pool of lightPools) {
        const dx = (x + px - pool.x) / pool.rx;
        const dy = (y + py - pool.y) / pool.ry;
        const d2 = dx * dx + dy * dy;
        if (d2 < 1) {
          lit += (1 - d2) ** 1.4 * (pool.strength ?? 0.35);
        }
      }

      if (isSeamH) {
        lit *= 0.38;
      } else if (isSeamV) {
        lit *= 0.48;
      } else if (py % 6 === 1) {
        lit += 0.06;
      }

      let col = sampleRampDither(ramp, clamp(lit, 0, 1), x + px, y + py);
      for (const pool of lightPools) {
        if (!pool.tint) continue;
        const dx = (x + px - pool.x) / pool.rx;
        const dy = (y + py - pool.y) / pool.ry;
        const d2 = dx * dx + dy * dy;
        if (d2 < 1) {
          const f = (1 - d2) ** 1.5 * (pool.tintAlpha ?? 0.32);
          col = [
            clamp(Math.round(col[0] + (pool.tint[0] - col[0]) * f), 0, 255),
            clamp(Math.round(col[1] + (pool.tint[1] - col[1]) * f), 0, 255),
            clamp(Math.round(col[2] + (pool.tint[2] - col[2]) * f), 0, 255),
          ];
        }
      }
      surf.setPx(x + px, y + py, col, 255);
    }
  }
}
