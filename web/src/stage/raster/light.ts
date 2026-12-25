// 그림판에 빛을 계산한다: 해·등불·그림자·모서리 그늘·공기 원근을 더해 재질의 밝기 단계를 고른다.
import type { Plate } from "./plate";
import { finish } from "./steps";
import { bayerThreshold, type RGB } from "./surface";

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

/** 빛까지 칠한 그림. (x, y)는 그림판 안에서 잘라 낸 자리다. */
interface LitImage {
  x: number;
  y: number;
  w: number;
  h: number;
  rgba: Uint8ClampedArray;
}

const BAYER_LUT = new Float32Array(16);
for (let y = 0; y < 4; y += 1) {
  for (let x = 0; x < 4; x += 1) {
    BAYER_LUT[(y << 2) | x] = bayerThreshold(x, y);
  }
}

/** 색 있는 빛은 자기 색을 더하고 나머지 색을 걷어내, 밝아져도 뿌옇게 뜨지 않는다. */
function tinted(base: number, light: number, strongest: number, air: number, haze: number): number {
  const lost = base * 0.55 * Math.min(1, (strongest - light) / 255);
  const lit = base + (base * 0.5 + 14) * (light / 255) - lost;
  return lit + (air - lit) * haze;
}

/** 그림자를 찾아 빛 쪽으로 걸어가는 자리들. */
function shadowWalk([kx, ky]: Rig["key"]["dir"]) {
  const flat = Math.hypot(kx, ky) || 1;
  const count = SHADOW_STEPS / SHADOW_STRIDE;
  const dx = new Int32Array(count);
  const dy = new Int32Array(count);
  const dist = new Float32Array(count);
  for (let k = 0; k < count; k += 1) {
    dist[k] = (k + 1) * SHADOW_STRIDE;
    dx[k] = Math.round((kx / flat) * dist[k]);
    dy[k] = Math.round((ky / flat) * dist[k]);
  }
  return { count, dx, dy, dist };
}

/** 등불을 형 배열로 펼쳐, 픽셀마다 객체를 거치지 않는다. */
function lampTable(lamps: readonly Lamp[], ox: number, oy: number) {
  const column = (read: (lamp: Lamp) => number) => Float64Array.from(lamps, read);
  return {
    count: lamps.length,
    x: column((lamp) => lamp.x - ox),
    y: column((lamp) => lamp.y - oy),
    radius: column((lamp) => lamp.radius),
    radius2: column((lamp) => lamp.radius * lamp.radius),
    power: column((lamp) => lamp.power),
    reach: column((lamp) => lamp.reach ?? LAMP_REACH),
    r: column((lamp) => lamp.color[0]),
    g: column((lamp) => lamp.color[1]),
    b: column((lamp) => lamp.color[2]),
  };
}

interface LightJob {
  plate: Plate;
  rig: Rig;
  ox: number;
  oy: number;
  image: LitImage;
  walk: ReturnType<typeof shadowWalk>;
  lamps: ReturnType<typeof lampTable>;
}

/** [from, to) 줄에 빛을 칠한다. 픽셀마다 도는 자리라 함수 호출과 할당을 두지 않는다. */
function lightBand(job: LightJob, from: number, to: number): void {
  const { rig, ox, oy, image, walk, lamps } = job;
  const { x: x0, y: y0, w, rgba } = image;
  const x1 = x0 + w;
  const {
    w: pw,
    h: ph,
    ramp: pRamp,
    ramps: pRamps,
    unlit: pUnlit,
    tone: pTone,
    nx: pNx,
    ny: pNy,
    z: pZ,
  } = job.plate;
  const { key, haze, sky } = rig;
  const [kx, ky, kz] = key.dir;
  const [keyR, keyG, keyB] = key.color;
  const [airR, airG, airB] = haze.color;
  const gate = key.gate ?? wideOpen;
  const activeLamps = new Int32Array(lamps.count);

  // 깊이는 면 단위로 같아서, 바뀔 때만 바탕빛과 공기색을 다시 구한다.
  let lastZ = Number.NaN;
  let ambient = 0;
  let air = 0;

  for (let y = from; y < to; y += 1) {
    let activeCount = 0;
    for (let k = 0; k < lamps.count; k += 1) {
      const dy = lamps.y[k] - y;
      if (dy > -lamps.radius[k] && dy < lamps.radius[k]) {
        activeLamps[activeCount] = k;
        activeCount += 1;
      }
    }
    const rowOff = y * pw;
    const outRow = (y - y0) * w;
    const bayerRow = ((y + oy) & 3) << 2;

    for (let x = x0; x < x1; x += 1) {
      const i = rowOff + x;
      const rampIdx = pRamp[i];
      if (rampIdx === 0) continue;
      const ramp = pRamps[rampIdx - 1];
      const unlit = pUnlit[i] === 1;
      const threshold = BAYER_LUT[bayerRow | ((x + ox) & 3)];
      let level = pTone[i];
      let r = 0;
      let g = 0;
      let b = 0;
      if (!unlit) {
        const z = pZ[i];
        if (z !== lastZ) {
          lastZ = z;
          ambient = rig.ambient(z);
          air = haze.amount(z);
        }
        const nx = pNx[i];
        const ny = pNy[i];
        const nzSq = 1 - nx * nx - ny * ny;
        const nz = nzSq > 0 ? Math.sqrt(nzSq) : 0;

        // 맞닿은 그늘 계산을 인라인으로 처리해 함수 호출·배열 접근을 줄인다.
        let crease = 0;
        if (y >= 2 && pRamp[i - pw * 2] !== 0 && z - pZ[i - pw * 2] > 0.025) crease += 0.07;
        if (x >= 2 && pRamp[i - 2] !== 0 && z - pZ[i - 2] > 0.025) crease += 0.05;
        if (x + 2 < pw && pRamp[i + 2] !== 0 && z - pZ[i + 2] > 0.025) crease += 0.05;
        if (y + 2 < ph && pRamp[i + pw * 2] !== 0 && z - pZ[i + pw * 2] > 0.025) crease += 0.05;
        if (y >= 5 && pRamp[i - pw * 5] !== 0 && z - pZ[i - pw * 5] > 0.025) crease += 0.04;

        level += ambient - ny * sky - crease;

        const dot = nx * kx + ny * ky + nz * kz;
        const facing = Math.max(dot, 0);
        const lit = facing > 0.02 ? facing * gate(x + ox, y + oy, z) : 0;
        if (lit > 0.02) {
          let shadowed = false;
          for (let k = 0; k < walk.count; k += 1) {
            const qx = x + walk.dx[k];
            const qy = y + walk.dy[k];
            if (qx < 0 || qy < 0 || qx >= pw || qy >= ph) break;
            const q = qy * pw + qx;
            if (pRamp[q] === 0) continue;
            const gap = (z - pZ[q]) * SHADOW_SPREAD;
            if (gap <= 1.5) continue;
            const diff = gap - walk.dist[k];
            const tol = SHADOW_THICKNESS + gap * 0.25;
            if (diff >= -tol && diff <= tol) {
              shadowed = true;
              break;
            }
          }
          if (!shadowed) {
            const sun = lit * key.power;
            level += sun;
            const tint = Math.floor(sun * TINT_STEPS + threshold) / TINT_STEPS;
            r += keyR * tint;
            g += keyG * tint;
            b += keyB * tint;
          }
        }
        for (let m = 0; m < activeCount; m += 1) {
          const k = activeLamps[m];
          if (z > lamps.reach[k]) continue;
          const dx = lamps.x[k] - x;
          const dy = lamps.y[k] - y;
          const gap2 = dx * dx + dy * dy;
          const d2 = gap2 / lamps.radius2[k];
          if (d2 >= 1) continue;
          const d = Math.sqrt(gap2) + 6;
          const fall = 1 - d2;
          const nd = 0.45 + (nx * dx) / d + (ny * dy) / d + nz * 0.25;
          const glow = fall * fall * lamps.power[k] * Math.max(0, Math.min(1.3, nd));
          level += glow * 0.6;
          const tint = Math.floor(glow * TINT_STEPS + threshold) / TINT_STEPS;
          r += lamps.r[k] * tint;
          g += lamps.g[k] * tint;
          b += lamps.b[k] * tint;
        }
      }
      const top = ramp.length - 1;
      let idx = Math.floor(level * top + 0.5 + (threshold - 0.5) * DITHER);
      if (idx < 0) idx = 0;
      else if (idx > top) idx = top;
      const color = ramp[idx];
      const strongest = Math.max(r, g, b);
      const fog = unlit ? 0 : air;
      const o = (outRow + x - x0) * 4;
      rgba[o] = tinted(color[0], r, strongest, airR, fog);
      rgba[o + 1] = tinted(color[1], g, strongest, airG, fog);
      rgba[o + 2] = tinted(color[2], b, strongest, airB, fog);
      rgba[o + 3] = 255;
    }
  }
}

/** 한 번에 칠하는 줄 수. 느린 휴대폰에서도 한 조각이 50ms를 넘지 않는다(PERF-001). */
const BAND = 40;

/** 그려진 네모만 칠한다. 빈 픽셀은 투명하다. (ox, oy)는 그림판이 무대 어디에 놓이는지다. */
export function* lightInBands(plate: Plate, rig: Rig, ox = 0, oy = 0): Generator<void, LitImage> {
  const { x0, y0, x1, y1 } = plate.bounds;
  const w = Math.max(0, x1 - x0);
  const h = Math.max(0, y1 - y0);
  const image = { x: x0, y: y0, w, h, rgba: new Uint8ClampedArray(w * h * 4) };
  const walk = shadowWalk(rig.key.dir);
  const job = { plate, rig, ox, oy, image, walk, lamps: lampTable(rig.lamps, ox, oy) };
  for (let y = y0; y < y0 + h; y += BAND) {
    if (y > y0) yield;
    lightBand(job, y, Math.min(y + BAND, y0 + h));
  }
  return image;
}

export const lightPlate = (...plate: Parameters<typeof lightInBands>): LitImage =>
  finish(lightInBands(...plate));
