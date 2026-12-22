// Pure-code 480x270 integer pixel framebuffer with 4x4 Bayer dithering and procedural materials.

export const LOGICAL_W = 480;
export const LOGICAL_H = 270;

export type RGB = readonly [number, number, number];

const BAYER_4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5] as const;

export function bayerThreshold(x: number, y: number): number {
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

export function makeRamp(hexes: readonly string[]): RGB[] {
  return hexes.map(hexToRgb);
}

/** 정수 픽셀 붓. 도형은 여기 한 번만 정의하고, 어디에 찍는지는 하위 클래스가 정한다. */
export abstract class PixelBrush {
  abstract fillRect(x: number, y: number, w: number, h: number, c: RGB, a?: number): void;

  setPx(x: number, y: number, c: RGB, a = 255): void {
    this.fillRect(x, y, 1, 1, c, a);
  }

  drawLine(x0: number, y0: number, x1: number, y1: number, c: RGB, a = 255): void {
    let x = x0 | 0;
    let y = y0 | 0;
    const ex = x1 | 0;
    const ey = y1 | 0;
    const dx = Math.abs(ex - x);
    const dy = -Math.abs(ey - y);
    const sx = x < ex ? 1 : -1;
    const sy = y < ey ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.setPx(x, y, c, a);
      if (x === ex && y === ey) return;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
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
    const inside = (px: number, ny: number) => {
      const nx = (px - cx) / Math.max(0.5, rx);
      return 1 - (nx * nx + ny * ny);
    };
    for (let py = Math.floor(cy - ry); py <= Math.ceil(cy + ry); py += 1) {
      const ny = (py - cy) / Math.max(0.5, ry);
      let x0 = Math.floor(cx - rx);
      let x1 = Math.ceil(cx + rx);
      while (x0 <= x1 && inside(x0, ny) < 0) x0 += 1;
      while (x1 >= x0 && inside(x1, ny) < 0) x1 -= 1;
      if (x0 > x1) continue;
      if (!dither) {
        this.fillRect(x0, py, x1 - x0 + 1, 1, c, a);
        continue;
      }
      for (let px = x0; px <= x1; px += 1) {
        const edge = 1 - Math.sqrt(1 - inside(px, ny));
        if (edge * 1.4 > bayerThreshold(px, py)) this.setPx(px, py, c, a);
      }
    }
  }

  strokeRect(x: number, y: number, w: number, h: number, c: RGB, a = 255): void {
    this.fillRect(x, y, w, 1, c, a);
    this.fillRect(x, y + h - 1, w, 1, c, a);
    this.fillRect(x, y, 1, h, c, a);
    this.fillRect(x + w - 1, y, 1, h, c, a);
  }
}

export function createLayer(w = LOGICAL_W, h = LOGICAL_H): CanvasRenderingContext2D {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas context unavailable");
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

export function toCanvas(rgba: Uint8ClampedArray, w: number, h: number): HTMLCanvasElement {
  const ctx = createLayer(w, h);
  const image = ctx.createImageData(w, h);
  image.data.set(rgba);
  ctx.putImageData(image, 0, 0);
  return ctx.canvas;
}

/** 매 프레임 바뀌는 획을 캔버스에 직접 찍는 붓. */
export class LayerBrush extends PixelBrush {
  private readonly styles = new Map<number, string>();

  constructor(readonly ctx: CanvasRenderingContext2D) {
    super();
  }

  fillRect(x: number, y: number, w: number, h: number, c: RGB, a = 255): void {
    // 투명도는 16단계로 묶어 색 문자열을 다시 만들지 않는다.
    const alpha = Math.round(a / 17);
    const key = ((c[0] << 16) | (c[1] << 8) | c[2]) * 16 + alpha;
    let style = this.styles.get(key);
    if (!style) {
      style = `rgba(${c[0]},${c[1]},${c[2]},${alpha / 15})`;
      this.styles.set(key, style);
    }
    this.ctx.fillStyle = style;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    this.ctx.fillRect(ix, iy, Math.floor(x + w) - ix, Math.floor(y + h) - iy);
  }
}

/** 색을 바로 찍어 한 번 굽는 정수 픽셀 프레임버퍼. */
export class PixelSurface extends PixelBrush {
  readonly w: number;
  readonly h: number;
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly imageData: ImageData;
  readonly data: Uint8ClampedArray;

  constructor(w = LOGICAL_W, h = LOGICAL_H) {
    super();
    this.w = w;
    this.h = h;
    this.ctx = createLayer(w, h);
    this.canvas = this.ctx.canvas;
    this.imageData = this.ctx.createImageData(w, h);
    this.data = this.imageData.data;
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

  commit(): HTMLCanvasElement {
    this.ctx.putImageData(this.imageData, 0, 0);
    return this.canvas;
  }
}
