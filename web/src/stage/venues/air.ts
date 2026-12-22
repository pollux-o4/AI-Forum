// 공기 중에 보이는 빛: 창에서 드는 빛줄기, 등불의 빛무리, 발언자를 따라가는 조명.
// 흐림 필터 대신 몇 단계로 끊은 밝기를 써서 픽셀 격자를 지킨다.
import type { Point } from "../cast/blocking";
import {
  bayerThreshold,
  createLayer,
  LOGICAL_H,
  LOGICAL_W,
  type RGB,
  toCanvas,
} from "../raster/surface";
import type { Halo, Shaft } from "./venue";

const SHAFT_STEPS = 14;
const HALO_STEPS = 7;
const SPOT_REACH = 74;

/** screen 합성용 불투명 판. 검은 곳은 화면을 바꾸지 않는다. */
export function bakeShafts(shafts: readonly Shaft[]): HTMLCanvasElement {
  const rgba = new Uint8ClampedArray(LOGICAL_W * LOGICAL_H * 4);
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
  for (const { top, slide, color, strength } of shafts) {
    const [a, b] = top;
    for (let y = Math.min(a.y, b.y); y < a.y + slide.y && y < LOGICAL_H; y += 1) {
      const f = (y - a.y) / slide.y;
      if (f < 0) continue;
      const x0 = a.x + slide.x * f;
      const x1 = b.x + slide.x * f + f * 16;
      // 들어오는 곳에서 가장 진하고, 바닥에 닿기 전에 옅어진다.
      const fade = strength * (1 - f) ** 0.8;
      for (let x = Math.round(x0); x < x1; x += 1) {
        if (x < 0 || x >= LOGICAL_W) continue;
        const k = Math.floor(fade * SHAFT_STEPS * 2 + bayerThreshold(x, y)) / (SHAFT_STEPS * 2);
        const i = (y * LOGICAL_W + x) * 4;
        for (let c = 0; c < 3; c += 1) rgba[i + c] = Math.max(rgba[i + c], color[c] * k);
      }
    }
  }
  return toCanvas(rgba, LOGICAL_W, LOGICAL_H);
}

export function bakeHalo({ radius, color }: Halo): HTMLCanvasElement {
  const size = radius * 2 + 1;
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const f = Math.max(0, 1 - Math.hypot(x - radius, y - radius) / radius);
      const k = (Math.floor(f * f * HALO_STEPS + bayerThreshold(x, y)) / HALO_STEPS) * 0.62;
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c += 1) rgba[i + c] = color[c] * k;
      rgba[i + 3] = 255;
    }
  }
  return toCanvas(rgba, size, size);
}

/** 위에서 내려오는 원뿔과 바닥의 둥근 웅덩이. 그림은 고정하고 위치만 옮긴다. */
export class Spotlight {
  private readonly pool: HTMLCanvasElement;
  private readonly styles: readonly string[];
  private readonly from: number;
  private aim: Point = { x: Number.NaN, y: Number.NaN };
  private cones: readonly Path2D[] = [];

  constructor({ x, color }: { x: number; color: RGB }) {
    this.from = x;
    this.styles = [0.07, 0.07, 0.08].map((alpha) => `rgba(${color.join()},${alpha})`);
    const ctx = createLayer(SPOT_REACH + 1, 27);
    for (const [grow, alpha] of [
      [1, 0.12],
      [0.78, 0.13],
      [0.52, 0.15],
    ]) {
      ctx.fillStyle = `rgba(${color.join()},${alpha})`;
      for (let y = 0; y < 27; y += 1) {
        const half = Math.sqrt(Math.max(0, 1 - ((y - 13) / (13 * grow)) ** 2));
        const w = Math.round((SPOT_REACH / 2) * grow * half);
        ctx.fillRect(SPOT_REACH / 2 - w, y, w * 2, 1);
      }
    }
    this.pool = ctx.canvas;
  }

  draw(ctx: CanvasRenderingContext2D, at: Point): void {
    const x = Math.round(at.x);
    const y = Math.round(at.y);
    if (x !== this.aim.x || y !== this.aim.y) {
      this.aim = { x, y };
      this.cones = this.styles.map((_, i) => this.cone(x, y, 1 - i * 0.28));
    }
    this.cones.forEach((cone, i) => {
      ctx.fillStyle = this.styles[i];
      ctx.fill(cone);
    });
    ctx.drawImage(this.pool, x - SPOT_REACH / 2, y - 13);
  }

  /** 발언자가 서 있는 동안에는 같은 원뿔을 다시 쓴다. */
  private cone(x: number, y: number, narrow: number): Path2D {
    const path = new Path2D();
    for (let row = 0; row < y; row += 2) {
      const f = row / y;
      const half = Math.round((5 + f * 28) * narrow);
      const cx = Math.round(this.from + (x - this.from) * f);
      path.rect(cx - half, row, half * 2, Math.min(2, y - row));
    }
    return path;
  }
}
