// 빛을 받기 전의 그림판. 픽셀마다 재질(ramp·tone), 향한 방향(nx·ny), 깊이(z)만 적고 색은 light.ts가 정한다.
import { hash2, LOGICAL_H, LOGICAL_W, type RGB } from "./surface";

/** 한 재질의 붓. z는 0(눈앞)..1(하늘). */
export interface Ink {
  /** 그늘에서 밝은 곳 순서. */
  ramp: readonly RGB[];
  tone: number;
  z: number;
  /** 스스로 빛나거나 이미 완성된 색이라 조명을 받지 않는다. */
  unlit?: boolean;
}

export interface Vec {
  x: number;
  y: number;
}

/** 표면 위 한 점의 밝기 차이와 방향을 적어 넣는 자리. 픽셀마다 새 객체를 만들지 않으려고 돌려쓴다. */
export interface Texel {
  tone: number;
  nx: number;
  ny: number;
  skip: boolean;
}
export type Texture = (x: number, y: number, out: Texel) => void;

const texel: Texel = { tone: 0, nx: 0, ny: 0, skip: false };

/** 그려진 픽셀을 모두 담는 가장 작은 네모. */
interface Bounds {
  x0: number;
  y0: number;
  /** 끝은 포함하지 않는다. */
  x1: number;
  y1: number;
}

export class Plate {
  readonly bounds: Bounds;
  private lastRamp: readonly RGB[] | null = null;
  private lastRampId = 0;
  readonly ramps: (readonly RGB[])[] = [];
  /** 0이면 빈 픽셀, 아니면 ramps 번호 + 1. */
  readonly ramp: Uint8Array;
  readonly tone: Float32Array;
  readonly nx: Float32Array;
  readonly ny: Float32Array;
  readonly z: Float32Array;
  readonly unlit: Uint8Array;

  constructor(
    readonly w = LOGICAL_W,
    readonly h = LOGICAL_H,
  ) {
    const n = w * h;
    this.ramp = new Uint8Array(n);
    this.tone = new Float32Array(n);
    this.nx = new Float32Array(n);
    this.ny = new Float32Array(n);
    this.z = new Float32Array(n);
    this.unlit = new Uint8Array(n);
    this.bounds = { x0: w, y0: h, x1: 0, y1: 0 };
  }

  /** 다시 그릴 수 있게 비운다. 큰 배열을 겹마다 새로 잡지 않으려고 그려진 줄만 지운다. */
  clear(): void {
    const { bounds, w } = this;
    if (bounds.y1 > bounds.y0) this.ramp.fill(0, bounds.y0 * w, bounds.y1 * w);
    Object.assign(bounds, { x0: w, y0: this.h, x1: 0, y1: 0 });
    this.ramps.length = 0;
    this.lastRamp = null;
  }

  put(x: number, y: number, ink: Ink, tone = 0, nx = 0, ny = 0): void {
    const px = Math.round(x);
    const py = Math.round(y);
    if (px < 0 || py < 0 || px >= this.w || py >= this.h) return;
    const i = py * this.w + px;
    const { bounds } = this;
    if (px < bounds.x0) bounds.x0 = px;
    if (px >= bounds.x1) bounds.x1 = px + 1;
    if (py < bounds.y0) bounds.y0 = py;
    if (py >= bounds.y1) bounds.y1 = py + 1;
    this.ramp[i] = ink.ramp === this.lastRamp ? this.lastRampId : this.rampId(ink.ramp);
    this.tone[i] = ink.tone + tone;
    this.nx[i] = nx;
    this.ny[i] = ny;
    this.z[i] = ink.z;
    this.unlit[i] = ink.unlit ? 1 : 0;
  }

  /** 이미 그린 픽셀의 밝기만 바꾼다(이음매·얼룩). */
  shade(x: number, y: number, tone: number): void {
    const px = Math.round(x);
    const py = Math.round(y);
    if (px < 0 || py < 0 || px >= this.w || py >= this.h) return;
    this.tone[py * this.w + px] += tone;
  }

  rect(x: number, y: number, w: number, h: number, ink: Ink, texture?: Texture): void {
    for (let py = y; py < y + h; py += 1) {
      for (let px = x; px < x + w; px += 1) this.dab(px, py, ink, texture);
    }
  }

  /** 닫힌 다각형. */
  poly(points: readonly Vec[], ink: Ink, texture?: Texture): void {
    const ys = points.map((p) => p.y);
    const y1 = Math.ceil(Math.max(...ys));
    for (let y = Math.floor(Math.min(...ys)); y <= y1; y += 1) {
      const cuts: number[] = [];
      points.forEach((a, i) => {
        const b = points[(i + 1) % points.length];
        if (a.y <= y !== b.y <= y) cuts.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
      });
      cuts.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cuts.length; i += 2) {
        for (let x = Math.round(cuts[i]); x < Math.round(cuts[i + 1]); x += 1) {
          this.dab(x, y, ink, texture);
        }
      }
    }
  }

  /** 둥근 덩어리. 방향이 공처럼 바깥을 향한다. */
  ball(cx: number, cy: number, rx: number, ry: number, ink: Ink, texture?: Texture): void {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y += 1) {
      for (let x = Math.floor(cx - rx); x <= cx + rx; x += 1) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        if (nx * nx + ny * ny > 1) continue;
        texel.tone = 0;
        texel.skip = false;
        texture?.(x, y, texel);
        if (!texel.skip) this.put(x, y, ink, texel.tone, nx * 0.95, ny * 0.95);
      }
    }
  }

  /** 굵기가 변하는 둥근 막대. 기둥·줄기·팔다리에 쓴다. */
  tube(a: Vec, b: Vec, r0: number, r1: number, ink: Ink, texture?: Texture): void {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy || 1;
    const len = Math.sqrt(len2);
    const pad = Math.max(r0, r1) + 1;
    const x1 = Math.max(a.x, b.x) + pad;
    const y1 = Math.max(a.y, b.y) + pad;
    for (let y = Math.floor(Math.min(a.y, b.y) - pad); y <= y1; y += 1) {
      for (let x = Math.floor(Math.min(a.x, b.x) - pad); x <= x1; x += 1) {
        const f = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len2));
        const r = r0 + (r1 - r0) * f;
        if (Math.hypot(x - a.x - dx * f, y - a.y - dy * f) > r) continue;
        const side = ((x - a.x) * -dy + (y - a.y) * dx) / len / Math.max(r, 0.5);
        texel.tone = 0;
        texel.skip = false;
        texture?.(x, y, texel);
        if (!texel.skip) {
          this.put(x, y, ink, texel.tone, (-dy / len) * side * 0.9, (dx / len) * side * 0.9);
        }
      }
    }
  }

  /** 1px 선. thick을 주면 세로로 두꺼워진다. */
  line(a: Vec, b: Vec, ink: Ink, thick = 1, ny = 0): void {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))));
    for (let i = 0; i <= steps; i += 1) {
      const x = a.x + ((b.x - a.x) * i) / steps;
      const y = a.y + ((b.y - a.y) * i) / steps;
      for (let k = 0; k < thick; k += 1) this.put(x, y + k, ink, k ? -0.12 : 0, 0, ny);
    }
  }

  /** 빛을 받는 윗면과 그늘진 아랫면이 있는 가로 보(선반·처마·난간). */
  ledge(x: number, y: number, w: number, h: number, ink: Ink): void {
    this.rect(x, y, w, h, ink, (_x, py, o) => {
      const row = py - y;
      o.ny = row === 0 ? -0.9 : row === h - 1 ? 0.8 : -0.1;
      o.tone = row === 0 ? 0.12 : row === h - 1 ? -0.16 : 0;
    });
  }

  private dab(x: number, y: number, ink: Ink, texture?: Texture): void {
    if (!texture) {
      this.put(x, y, ink);
      return;
    }
    texel.tone = 0;
    texel.nx = 0;
    texel.ny = 0;
    texel.skip = false;
    texture(x, y, texel);
    if (!texel.skip) this.put(x, y, ink, texel.tone, texel.nx, texel.ny);
  }

  private rampId(ramp: readonly RGB[]): number {
    const at = this.ramps.indexOf(ramp);
    this.lastRamp = ramp;
    this.lastRampId = at >= 0 ? at + 1 : this.ramps.push(ramp);
    return this.lastRampId;
  }
}

/** 방금 읽은 덩어리의 네 귀. 이웃한 픽셀은 거의 같은 덩어리에 있어 난수를 다시 만들지 않는다. */
const patch = { gx: Number.NaN, gy: 0, seed: 0, a: 0, b: 0, c: 0, d: 0 };

/** 크기가 cell인 덩어리로 뭉친 부드러운 난수(0..1). 점 잡티 대신 얼룩을 만든다. */
export function blotch(x: number, y: number, cell: number, seed: number): number {
  const gx = Math.floor(x / cell);
  const gy = Math.floor(y / cell);
  if (gx !== patch.gx || gy !== patch.gy || seed !== patch.seed) {
    patch.gx = gx;
    patch.gy = gy;
    patch.seed = seed;
    patch.a = hash2(gx, gy, seed);
    patch.b = hash2(gx + 1, gy, seed);
    patch.c = hash2(gx, gy + 1, seed);
    patch.d = hash2(gx + 1, gy + 1, seed);
  }
  const fx = x / cell - gx;
  const fy = y / cell - gy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const top = patch.a * (1 - sx) + patch.b * sx;
  const low = patch.c * (1 - sx) + patch.d * sx;
  return top * (1 - sy) + low * sy;
}
