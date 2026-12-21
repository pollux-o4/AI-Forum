// Pure-code 480x270 integer pixel framebuffer with 4x4 Bayer dithering and procedural materials.

export const LOGICAL_W = 480;
export const LOGICAL_H = 270;

export type RGB = readonly [number, number, number];

export interface LightPool {
  x: number;
  y: number;
  rx: number;
  ry: number;
  strength?: number;
  tint?: RGB;
  tintAlpha?: number;
}

const BAYER_4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5] as const;

function bayerThreshold(x: number, y: number): number {
  return (BAYER_4[((y & 3) << 2) | (x & 3)] + 0.5) / 16;
}

function hexToRgb(hex: string): RGB {
  const clean = hex.replace("#", "");
  const n = Number.parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function hash2(x: number, y: number, seed = 1337): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export function sampleRamp(ramp: readonly RGB[], t: number): RGB {
  const clamped = clamp(t, 0, 1);
  const idx = clamped * (ramp.length - 1);
  const i0 = Math.floor(idx);
  const i1 = Math.min(ramp.length - 1, i0 + 1);
  const f = idx - i0;
  const c0 = ramp[i0];
  const c1 = ramp[i1];
  return [
    Math.round(c0[0] + (c1[0] - c0[0]) * f),
    Math.round(c0[1] + (c1[1] - c0[1]) * f),
    Math.round(c0[2] + (c1[2] - c0[2]) * f),
  ];
}

export function sampleRampDither(ramp: readonly RGB[], t: number, x: number, y: number): RGB {
  const scaled = clamp(t, 0, 1) * (ramp.length - 1);
  const i0 = Math.floor(scaled);
  const i1 = Math.min(ramp.length - 1, i0 + 1);
  const frac = scaled - i0;
  return frac > bayerThreshold(x, y) ? ramp[i1] : ramp[i0];
}

export function makeRamp(hexes: readonly string[]): RGB[] {
  return hexes.map(hexToRgb);
}

export class PixelSurface {
  readonly w: number;
  readonly h: number;
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly imageData: ImageData;
  readonly data: Uint8ClampedArray;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.canvas = document.createElement("canvas");
    this.canvas.width = w;
    this.canvas.height = h;
    const ctx = this.canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      throw new Error("2D canvas context unavailable");
    }
    this.ctx = ctx;
    this.ctx.imageSmoothingEnabled = false;
    this.imageData = this.ctx.createImageData(w, h);
    this.data = this.imageData.data;
  }

  clear(): void {
    this.data.fill(0);
  }

  setPx(x: number, y: number, c: RGB, a = 255): void {
    const ix = x | 0;
    const iy = y | 0;
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return;
    const i = (iy * this.w + ix) * 4;
    if (a >= 255) {
      this.data[i] = c[0];
      this.data[i + 1] = c[1];
      this.data[i + 2] = c[2];
      this.data[i + 3] = 255;
      return;
    }
    if (a <= 0) return;
    const sa = a / 255;
    const da = this.data[i + 3] / 255;
    const outA = sa + da * (1 - sa);
    if (outA <= 0) return;
    this.data[i] = Math.round((c[0] * sa + this.data[i] * da * (1 - sa)) / outA);
    this.data[i + 1] = Math.round((c[1] * sa + this.data[i + 1] * da * (1 - sa)) / outA);
    this.data[i + 2] = Math.round((c[2] * sa + this.data[i + 2] * da * (1 - sa)) / outA);
    this.data[i + 3] = Math.round(outA * 255);
  }

  getPx(x: number, y: number): [number, number, number, number] {
    const ix = x | 0;
    const iy = y | 0;
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return [0, 0, 0, 0];
    const i = (iy * this.w + ix) * 4;
    return [this.data[i], this.data[i + 1], this.data[i + 2], this.data[i + 3]];
  }

  fillRect(x: number, y: number, w: number, h: number, c: RGB, a = 255): void {
    const x0 = Math.max(0, x | 0);
    const y0 = Math.max(0, y | 0);
    const x1 = Math.min(this.w, (x + w) | 0);
    const y1 = Math.min(this.h, (y + h) | 0);
    for (let py = y0; py < y1; py += 1) {
      for (let px = x0; px < x1; px += 1) {
        this.setPx(px, py, c, a);
      }
    }
  }

  fillDitherGradV(x: number, y: number, w: number, h: number, ramp: readonly RGB[]): void {
    const x0 = Math.max(0, x | 0);
    const y0 = Math.max(0, y | 0);
    const x1 = Math.min(this.w, (x + w) | 0);
    const y1 = Math.min(this.h, (y + h) | 0);
    const denom = Math.max(1, h - 1);
    for (let py = y0; py < y1; py += 1) {
      const t = (py - y) / denom;
      for (let px = x0; px < x1; px += 1) {
        this.setPx(px, py, sampleRampDither(ramp, t, px, py), 255);
      }
    }
  }

  drawLine(x0: number, y0: number, x1: number, y1: number, c: RGB, a = 255): void {
    let ix0 = x0 | 0;
    let iy0 = y0 | 0;
    const ix1 = x1 | 0;
    const iy1 = y1 | 0;
    const dx = Math.abs(ix1 - ix0);
    const sx = ix0 < ix1 ? 1 : -1;
    const dy = -Math.abs(iy1 - iy0);
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.setPx(ix0, iy0, c, a);
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        ix0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        iy0 += sy;
      }
    }
  }

  fillEllipse(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    c: RGB,
    a = 255,
    dither = false,
  ): void {
    const x0 = Math.max(0, Math.floor(cx - rx));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + rx));
    const y0 = Math.max(0, Math.floor(cy - ry));
    const y1 = Math.min(this.h - 1, Math.ceil(cy + ry));
    for (let py = y0; py <= y1; py += 1) {
      const ny = (py - cy) / Math.max(0.5, ry);
      for (let px = x0; px <= x1; px += 1) {
        const nx = (px - cx) / Math.max(0.5, rx);
        const dist = nx * nx + ny * ny;
        if (dist <= 1) {
          if (dither) {
            const edge = 1 - Math.sqrt(dist);
            if (edge * 1.4 > bayerThreshold(px, py)) {
              this.setPx(px, py, c, a);
            }
          } else {
            this.setPx(px, py, c, a);
          }
        }
      }
    }
  }

  strokeRect(x: number, y: number, w: number, h: number, c: RGB, a = 255): void {
    this.fillRect(x, y, w, 1, c, a);
    this.fillRect(x, y + h - 1, w, 1, c, a);
    this.fillRect(x, y, 1, h, c, a);
    this.fillRect(x + w - 1, y, 1, h, c, a);
  }

  blit(src: PixelSurface, dx: number, dy: number): void {
    const ox = dx | 0;
    const oy = dy | 0;
    for (let sy = 0; sy < src.h; sy += 1) {
      const ty = oy + sy;
      if (ty < 0 || ty >= this.h) continue;
      for (let sx = 0; sx < src.w; sx += 1) {
        const tx = ox + sx;
        if (tx < 0 || tx >= this.w) continue;
        const si = (sy * src.w + sx) * 4;
        const sa = src.data[si + 3];
        if (sa === 0) continue;
        this.setPx(tx, ty, [src.data[si], src.data[si + 1], src.data[si + 2]], sa);
      }
    }
  }

  commit(): HTMLCanvasElement {
    this.ctx.putImageData(this.imageData, 0, 0);
    return this.canvas;
  }
}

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

export function drawWallSconce(
  surf: PixelSurface,
  emissive: PixelSurface,
  cx: number,
  cy: number,
  brassRamp: readonly RGB[],
  t: number,
): void {
  surf.fillRect(cx - 2, cy - 2, 5, 11, sampleRamp(brassRamp, 0.45));
  surf.fillRect(cx - 1, cy - 1, 3, 9, sampleRamp(brassRamp, 0.72));
  surf.setPx(cx, cy, sampleRamp(brassRamp, 0.95));
  surf.fillRect(cx - 4, cy + 2, 9, 2, sampleRamp(brassRamp, 0.6));
  surf.fillRect(cx - 3, cy + 1, 7, 1, sampleRamp(brassRamp, 0.9));
  surf.fillRect(cx - 2, cy - 6, 5, 7, [255, 240, 200], 110);
  surf.fillRect(cx - 1, cy - 2, 3, 3, [245, 232, 210]);
  const flick = Math.sin(t * 9.3 + cx * 0.4) > 0.2 ? -1 : 0;
  const white: RGB = [255, 252, 224];
  const gold: RGB = [255, 198, 72];
  const orange: RGB = [235, 108, 32];
  surf.fillRect(cx - 1, cy - 5, 3, 3, orange);
  surf.setPx(cx, cy - 6 + flick, orange);
  surf.fillRect(cx - 1, cy - 4, 3, 2, gold);
  surf.setPx(cx, cy - 4, white);
  surf.setPx(cx, cy - 3, white);
  emissive.fillEllipse(cx, cy - 4, 6, 6, gold, 180, true);
  emissive.fillEllipse(cx, cy - 4, 3, 3, white, 235);
}

interface JumbotronOptions {
  frameRamp: readonly RGB[];
  bgCol: RGB;
  waveColors: readonly [RGB, RGB, RGB];
  heatPct: number;
  mode: "classic" | "studio" | "cyber_clean";
  showArtwork: boolean;
}

export function drawPixelJumbotron(
  surf: PixelSurface,
  emissive: PixelSurface,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: JumbotronOptions,
  t: number,
): void {
  const { frameRamp, bgCol, waveColors, heatPct, mode, showArtwork } = opts;

  const leftChain = x + 14;
  const rightChain = x + w - 15;
  for (let cy = 0; cy < y; cy += 1) {
    const shade = (cy & 1) === 0 ? 0.85 : 0.3;
    surf.setPx(leftChain, cy, sampleRamp(frameRamp, shade));
    surf.setPx(leftChain + 1, cy, sampleRamp(frameRamp, shade * 0.5));
    surf.setPx(rightChain, cy, sampleRamp(frameRamp, shade));
    surf.setPx(rightChain + 1, cy, sampleRamp(frameRamp, shade * 0.5));
  }

  surf.fillRect(x - 3, y - 3, w + 6, h + 6, sampleRamp(frameRamp, 0.15));
  surf.fillRect(x - 2, y - 2, w + 4, h + 4, sampleRamp(frameRamp, 0.55));
  surf.fillRect(x - 2, y - 2, w + 4, 1, sampleRamp(frameRamp, 0.95));
  surf.fillRect(x - 2, y - 2, 1, h + 4, sampleRamp(frameRamp, 0.82));
  surf.fillRect(x - 2, y + h + 1, w + 4, 1, sampleRamp(frameRamp, 0.25));
  surf.fillRect(x + w + 1, y - 2, 1, h + 4, sampleRamp(frameRamp, 0.28));

  const corners: readonly (readonly [number, number])[] = [
    [x - 2, y - 2],
    [x + w + 1, y - 2],
    [x - 2, y + h + 1],
    [x + w + 1, y + h + 1],
  ];
  for (const [cx, cy] of corners) {
    surf.fillRect(cx - 1, cy - 1, 3, 3, sampleRamp(frameRamp, 0.72));
    surf.setPx(cx, cy, [255, 245, 200]);
    if (mode === "cyber_clean") {
      emissive.fillRect(cx - 1, cy - 1, 3, 3, waveColors[0], 200);
    }
  }

  for (let py = 0; py < h; py += 1) {
    const scan = (py & 1) === 0 ? 1 : 0.8;
    const sc: RGB = [
      Math.round(bgCol[0] * scan),
      Math.round(bgCol[1] * scan),
      Math.round(bgCol[2] * scan),
    ];
    for (let px = 0; px < w; px += 1) {
      surf.setPx(x + px, y + py, sc);
    }
  }

  if (mode === "cyber_clean") {
    surf.strokeRect(x, y, w, h, waveColors[0], 230);
    emissive.strokeRect(x - 1, y - 1, w + 2, h + 2, waveColors[0], 200);
    emissive.strokeRect(x, y, w, h, waveColors[1], 140);
  } else if (mode === "studio") {
    surf.strokeRect(x, y, w, h, waveColors[0], 170);
    emissive.strokeRect(x, y, w, h, waveColors[0], 110);
  } else {
    surf.strokeRect(x, y, w, h, sampleRamp(frameRamp, 0.7), 120);
    emissive.strokeRect(x - 1, y - 1, w + 2, h + 2, waveColors[1], 70);
  }

  if (showArtwork) {
    const midY = y + Math.floor(h * 0.44);
    if (mode === "studio") {
      const bars = 12;
      const bx0 = x + 12;
      const barSpacing = 6;
      for (let i = 0; i < bars; i += 1) {
        const amp = 0.28 + 0.65 * Math.abs(Math.sin(t * 2.1 + i * 0.55));
        const bh = Math.max(3, Math.round(amp * (h - 26)));
        const col = i < 6 ? waveColors[0] : i < 9 ? waveColors[1] : waveColors[2];
        surf.fillRect(bx0 + i * barSpacing, y + h - 16 - bh, 4, bh, col);
        emissive.fillRect(bx0 + i * barSpacing, y + h - 16 - bh, 4, Math.min(4, bh), col, 210);
      }
      const rx = x + w - 26;
      const ry = y + Math.floor(h * 0.42);
      for (let a = 0; a < 24; a += 1) {
        const ang = (a / 24) * Math.PI * 2;
        const px = Math.round(rx + Math.cos(ang) * 11);
        const py = Math.round(ry + Math.sin(ang) * 11);
        surf.setPx(px, py, waveColors[0], 190);
        emissive.setPx(px, py, waveColors[0], 140);
      }
      const sweep = t * 1.8;
      surf.drawLine(
        rx,
        ry,
        Math.round(rx + Math.cos(sweep) * 10),
        Math.round(ry + Math.sin(sweep) * 10),
        waveColors[1],
      );
      emissive.drawLine(
        rx,
        ry,
        Math.round(rx + Math.cos(sweep) * 10),
        Math.round(ry + Math.sin(sweep) * 10),
        waveColors[1],
        200,
      );
      surf.fillEllipse(rx, ry, 2, 2, [255, 255, 255]);
    } else {
      const bars = Math.floor((w - 20) / 3);
      for (let i = 0; i < bars; i += 1) {
        const u = i / Math.max(1, bars - 1);
        const env = Math.sin(u * Math.PI) * (0.45 + 0.55 * Math.abs(Math.sin(u * 9.5 + t * 1.7)));
        const amp = Math.max(2, Math.round(env * (h * 0.28)));
        const col = u < 0.46 ? waveColors[0] : u > 0.54 ? waveColors[1] : waveColors[2];
        const bx = x + 10 + i * 3;
        surf.fillRect(bx, midY - amp, 2, amp * 2 + 1, col);
        surf.setPx(bx, midY - amp, [255, 255, 255], 140);
        emissive.fillRect(bx, midY - amp, 2, amp * 2 + 1, col, 155);
      }
    }
  } else {
    // Subtle lower micro-waveform band in live mode so overlaid Korean text remains crisp
    const bars = Math.floor((w - 20) / 4);
    const baseY = y + h - 13;
    for (let i = 0; i < bars; i += 1) {
      const u = i / Math.max(1, bars - 1);
      const env = Math.sin(u * Math.PI) * (0.3 + 0.7 * Math.abs(Math.sin(u * 8 + t * 2.2)));
      const bh = Math.max(1, Math.round(env * (3 + heatPct * 4)));
      const col = u < 0.46 ? waveColors[0] : u > 0.54 ? waveColors[1] : waveColors[2];
      surf.fillRect(x + 10 + i * 4, baseY - bh, 2, bh, col, 150);
    }
  }

  // Segmented Heat Gauge bar cleanly separated at bottom
  const gx = x + 10;
  const gy = y + h - 8;
  const gw = w - 20;
  const gh = 4;
  surf.fillRect(gx - 1, gy - 1, gw + 2, gh + 2, [10, 14, 24]);
  const fillW = Math.round(gw * clamp(heatPct, 0, 1));
  for (let px = 0; px < gw; px += 1) {
    const gt = px / Math.max(1, gw - 1);
    if (px < fillW && px % 4 !== 3) {
      const c: RGB = gt < 0.45 ? waveColors[2] : gt < 0.78 ? [245, 180, 62] : [240, 72, 92];
      surf.fillRect(gx + px, gy, 1, gh, c);
      surf.setPx(gx + px, gy, [255, 248, 224], 150);
      emissive.fillRect(gx + px, gy, 1, gh, c, 155);
    } else if (px >= fillW && px % 4 !== 3) {
      surf.fillRect(gx + px, gy, 1, gh, [30, 38, 54]);
    }
  }
}
