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
const SHADOW_STRIDE = 2;
const SHADOW_SPREAD = 70;
const SHADOW_THICKNESS = 2;
/** 단계 사이를 섞는 폭. 작을수록 면이 깨끗하게 뭉친다. */
const DITHER = 0.3;
const TINT_STEPS = 6;
/** 따로 정하지 않은 등불이 닿는 가장 먼 깊이. */
const LAMP_REACH = 0.9;
const wideOpen = () => 1;
/** 맞닿은 그늘을 살피는 이웃과 그 무게. */
const CREASES = [
  [0, -2, 0.07],
  [-2, 0, 0.05],
  [2, 0, 0.05],
  [0, 2, 0.05],
  [0, -5, 0.04],
] as const;

/** 빛까지 칠한 그림. (x, y)는 그림판 안에서 잘라 낸 자리다. */
interface LitImage {
  x: number;
  y: number;
  w: number;
  h: number;
  rgba: Uint8ClampedArray;
}

/** 앞에 있는 물체가 빛 반대쪽으로 드리운 그림자를 찾는다. 살필 자리는 빛 방향마다 한 번만 정한다. */
function shadowCaster({ w, h, ramp, z }: Plate, lx: number, ly: number) {
  const count = SHADOW_STEPS / SHADOW_STRIDE;
  const steps = Array.from({ length: count }, (_, k) => (k + 1) * SHADOW_STRIDE);
  const dx = Int32Array.from(steps, (s) => Math.round(lx * s));
  const dy = Int32Array.from(steps, (s) => Math.round(ly * s));
  return (x: number, y: number, depth: number): boolean => {
    for (let k = 0; k < count; k += 1) {
      const qx = x + dx[k];
      const qy = y + dy[k];
      if (qx < 0 || qy < 0 || qx >= w || qy >= h) return false;
      const q = qy * w + qx;
      if (ramp[q] === 0) continue;
      const gap = (depth - z[q]) * SHADOW_SPREAD;
      if (gap <= 1.5) continue;
      if (Math.abs(gap - (k + 1) * SHADOW_STRIDE) <= SHADOW_THICKNESS + gap * 0.25) return true;
    }
    return false;
  };
}

/** 가까운 물체와 맞닿은 자리의 그늘. */
function creaseAt({ w, h, ramp, z }: Plate, x: number, y: number, depth: number): number {
  let crease = 0;
  for (let k = 0; k < CREASES.length; k += 1) {
    const near = CREASES[k];
    const qx = x + near[0];
    const qy = y + near[1];
    if (qx < 0 || qy < 0 || qx >= w || qy >= h) continue;
    const q = qy * w + qx;
    if (ramp[q] !== 0 && depth - z[q] > 0.025) crease += near[2];
  }
  return crease;
}

/** 색 있는 빛은 자기 색을 더하고 나머지 색을 걷어내, 밝아져도 뿌옇게 뜨지 않는다. */
function tinted(base: number, light: number, strongest: number, air: number, haze: number): number {
  const lost = base * 0.55 * Math.min(1, (strongest - light) / 255);
  const lit = base + (base * 0.5 + 14) * (light / 255) - lost;
  return lit + (air - lit) * haze;
}

/** 그려진 네모만 칠한다. 빈 픽셀은 투명하다. (ox, oy)는 그림판이 무대 어디에 놓이는지다. */
export function lightPlate(plate: Plate, rig: Rig, ox = 0, oy = 0): LitImage {
  const { x0, y0, x1, y1 } = plate.bounds;
  const w = Math.max(0, x1 - x0);
  const h = Math.max(0, y1 - y0);
  const rgba = new Uint8ClampedArray(w * h * 4);
  const { key, haze } = rig;
  const [kx, ky, kz] = key.dir;
  const [keyR, keyG, keyB] = key.color;
  const [airR, airG, airB] = haze.color;
  const flat = Math.hypot(kx, ky) || 1;
  const gate = key.gate ?? wideOpen;
  // 모든 등불을 같은 모양으로 맞춰야 안쪽 고리가 장소와 관계없이 빠르다.
  const allLamps = rig.lamps.map(({ x, y, radius, power, color, reach = LAMP_REACH }) => {
    return { x: x - ox, y: y - oy, radius, power, reach, r: color[0], g: color[1], b: color[2] };
  });
  const inShadow = shadowCaster(plate, kx / flat, ky / flat);
  // 깊이는 면 단위로 같아서, 바뀔 때만 바탕빛과 공기색을 다시 구한다.
  let lastZ = Number.NaN;
  let ambient = 0;
  let air = 0;

  for (let y = y0; y < y1; y += 1) {
    const lamps = allLamps.filter((lamp) => Math.abs(lamp.y - y) < lamp.radius);
    for (let x = x0; x < x1; x += 1) {
      const i = y * plate.w + x;
      if (plate.ramp[i] === 0) continue;
      const ramp = plate.ramps[plate.ramp[i] - 1];
      const unlit = plate.unlit[i] === 1;
      const threshold = bayerThreshold(x + ox, y + oy);
      let level = plate.tone[i];
      let r = 0;
      let g = 0;
      let b = 0;
      if (!unlit) {
        const z = plate.z[i];
        if (z !== lastZ) {
          lastZ = z;
          ambient = rig.ambient(z);
          air = haze.amount(z);
        }
        const nx = plate.nx[i];
        const ny = plate.ny[i];
        const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        level += ambient - ny * rig.sky - creaseAt(plate, x, y, z);
        const facing = Math.max(0, nx * kx + ny * ky + nz * kz);
        const lit = facing > 0.02 ? facing * gate(x + ox, y + oy, z) : 0;
        if (lit > 0.02 && !inShadow(x, y, z)) {
          const sun = lit * key.power;
          level += sun;
          const tint = Math.floor(sun * TINT_STEPS + threshold) / TINT_STEPS;
          r += keyR * tint;
          g += keyG * tint;
          b += keyB * tint;
        }
        for (let k = 0; k < lamps.length; k += 1) {
          const lamp = lamps[k];
          if (z > lamp.reach) continue;
          const dx = lamp.x - x;
          const dy = lamp.y - y;
          const gap2 = dx * dx + dy * dy;
          const d2 = gap2 / (lamp.radius * lamp.radius);
          if (d2 >= 1) continue;
          const d = Math.sqrt(gap2) + 6;
          const glow =
            (1 - d2) ** 2 *
            lamp.power *
            clamp(0.45 + (nx * dx) / d + (ny * dy) / d + nz * 0.25, 0, 1.3);
          level += glow * 0.6;
          const tint = Math.floor(glow * TINT_STEPS + threshold) / TINT_STEPS;
          r += lamp.r * tint;
          g += lamp.g * tint;
          b += lamp.b * tint;
        }
      }
      const top = ramp.length - 1;
      const color = ramp[clamp(Math.floor(level * top + 0.5 + (threshold - 0.5) * DITHER), 0, top)];
      const strongest = Math.max(r, g, b);
      const fog = unlit ? 0 : air;
      const o = ((y - y0) * w + x - x0) * 4;
      rgba[o] = tinted(color[0], r, strongest, airR, fog);
      rgba[o + 1] = tinted(color[1], g, strongest, airG, fog);
      rgba[o + 2] = tinted(color[2], b, strongest, airB, fog);
      rgba[o + 3] = 255;
    }
  }
  return { x: x0, y: y0, w, h, rgba };
}
