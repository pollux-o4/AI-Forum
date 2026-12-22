// 그림판에 빛을 계산한다: 해·등불·그림자·모서리 그늘·공기 원근을 더해 재질의 밝기 단계를 고른다.
import type { Plate } from "./plate";
import { bayerThreshold, clamp, type RGB } from "./surface";

export interface Lamp {
  x: number;
  y: number;
  radius: number;
  power: number;
  color: RGB;
  /** 이 깊이보다 먼 표면에는 닿지 않는다. */
  reach?: number;
}

export interface Rig {
  /** 깊이 z에서의 바탕 밝기. */
  ambient(z: number): number;
  /** 위를 향한 면이 하늘에서 더 받는 빛. */
  sky: number;
  key: {
    /** 표면에서 빛 쪽을 가리키는 방향. */
    dir: readonly [number, number, number];
    power: number;
    color: RGB;
    /** 창살이 가린 자리는 0, 볕이 드는 자리는 1. */
    gate?(x: number, y: number, z: number): number;
  };
  lamps: readonly Lamp[];
  haze: { color: RGB; amount(z: number): number };
}

const SHADOW_STEPS = 26;
const SHADOW_SPREAD = 70;
const SHADOW_THICKNESS = 2;
/** 단계 사이를 섞는 폭. 작을수록 면이 깨끗하게 뭉친다. */
const DITHER = 0.3;
const TINT_STEPS = 6;

/** 앞에 있는 물체가 빛 반대쪽으로 드리운 그림자. */
function shadowAt(plate: Plate, x: number, y: number, z: number, lx: number, ly: number): boolean {
  for (let s = 2; s <= SHADOW_STEPS; s += 2) {
    const qx = Math.round(x + lx * s);
    const qy = Math.round(y + ly * s);
    if (qx < 0 || qy < 0 || qx >= plate.w || qy >= plate.h) return false;
    const q = qy * plate.w + qx;
    if (!plate.ramp[q]) continue;
    const gap = (z - plate.z[q]) * SHADOW_SPREAD;
    if (gap > 1.5 && Math.abs(gap - s) <= SHADOW_THICKNESS + gap * 0.25) return true;
  }
  return false;
}

/** 가까운 물체와 맞닿은 자리의 그늘. */
function creaseAt(plate: Plate, i: number, x: number, y: number): number {
  const z = plate.z[i];
  let crease = 0;
  for (const [dx, dy, weight] of [
    [0, -2, 0.07],
    [-2, 0, 0.05],
    [2, 0, 0.05],
    [0, 2, 0.05],
    [0, -5, 0.04],
  ] as const) {
    const qx = x + dx;
    const qy = y + dy;
    if (qx < 0 || qy < 0 || qx >= plate.w || qy >= plate.h) continue;
    const q = qy * plate.w + qx;
    if (plate.ramp[q] && z - plate.z[q] > 0.025) crease += weight;
  }
  return crease;
}

/** 완성된 RGBA. 빈 픽셀은 투명하다. (ox, oy)는 그림판이 무대 어디에 놓이는지다. */
export function lightPlate(plate: Plate, rig: Rig, ox = 0, oy = 0): Uint8ClampedArray {
  const { w, h } = plate;
  const out = new Uint8ClampedArray(w * h * 4);
  const [kx, ky, kz] = rig.key.dir;
  const flat = Math.hypot(kx, ky) || 1;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      if (!plate.ramp[i]) continue;
      const ramp = plate.ramps[plate.ramp[i] - 1];
      const z = plate.z[i];
      const threshold = bayerThreshold(x + ox, y + oy);
      let level = plate.tone[i];
      let r = 0;
      let g = 0;
      let b = 0;
      if (!plate.unlit[i]) {
        const nx = plate.nx[i];
        const ny = plate.ny[i];
        const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        level += rig.ambient(z) - ny * rig.sky - creaseAt(plate, i, x, y);
        const facing = Math.max(0, nx * kx + ny * ky + nz * kz);
        const open = rig.key.gate ? rig.key.gate(x + ox, y + oy, z) : 1;
        if (facing * open > 0.02 && !shadowAt(plate, x, y, z, kx / flat, ky / flat)) {
          const sun = facing * open * rig.key.power;
          level += sun;
          const tint = Math.floor(sun * TINT_STEPS + threshold) / TINT_STEPS;
          r += rig.key.color[0] * tint;
          g += rig.key.color[1] * tint;
          b += rig.key.color[2] * tint;
        }
        for (const lamp of rig.lamps) {
          if (z > (lamp.reach ?? 0.9)) continue;
          const dx = lamp.x - x - ox;
          const dy = lamp.y - y - oy;
          const d2 = (dx * dx + dy * dy) / (lamp.radius * lamp.radius);
          if (d2 >= 1) continue;
          const d = Math.hypot(dx, dy) + 6;
          const lit =
            (1 - d2) ** 2 *
            lamp.power *
            clamp(0.45 + (nx * dx) / d + (ny * dy) / d + nz * 0.25, 0, 1.3);
          level += lit * 0.6;
          const tint = Math.floor(lit * TINT_STEPS + threshold) / TINT_STEPS;
          r += lamp.color[0] * tint;
          g += lamp.color[1] * tint;
          b += lamp.color[2] * tint;
        }
      }
      const step = clamp(
        Math.floor(level * (ramp.length - 1) + 0.5 + (threshold - 0.5) * DITHER),
        0,
        ramp.length - 1,
      );
      const color = ramp[step];
      const haze = plate.unlit[i] ? 0 : rig.haze.amount(z);
      const strongest = Math.max(r, g, b);
      // 색 있는 빛은 자기 색을 더하고 나머지 색을 걷어내, 밝아져도 뿌옇게 뜨지 않는다.
      const mix = (base: number, light: number, air: number) => {
        const lost = base * 0.55 * Math.min(1, (strongest - light) / 255);
        const lit = base + (base * 0.5 + 14) * (light / 255) - lost;
        return lit + (air - lit) * haze;
      };
      out[i * 4] = mix(color[0], r, rig.haze.color[0]);
      out[i * 4 + 1] = mix(color[1], g, rig.haze.color[1]);
      out[i * 4 + 2] = mix(color[2], b, rig.haze.color[2]);
      out[i * 4 + 3] = 255;
    }
  }
  return out;
}
