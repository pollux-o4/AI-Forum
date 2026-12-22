// 식물 화가. 잎맥·찢어진 잎·늘어짐처럼 윤곽으로 읽히는 특징만 그린다.
import type { Ink, Plate, Vec } from "./plate";
import { hash2 } from "./surface";

/** 밑동에서 끝으로, 가운데가 bend만큼 들린 곡선 위의 점과 접선. */
function along(a: Vec, b: Vec, bend: number, t: number): Vec & { tx: number; ty: number } {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2 - bend;
  const u = 1 - t;
  const tx = 2 * u * (mx - a.x) + 2 * t * (b.x - mx);
  const ty = 2 * u * (my - a.y) + 2 * t * (b.y - my);
  const len = Math.hypot(tx, ty) || 1;
  return {
    x: u * u * a.x + 2 * u * t * mx + t * t * b.x,
    y: u * u * a.y + 2 * u * t * my + t * t * b.y,
    tx: tx / len,
    ty: ty / len,
  };
}

/** 바나나 잎: 양쪽 반이 다른 방향을 향하고, 군데군데 결을 따라 찢어진다. */
export function broadLeaf(
  p: Plate,
  a: Vec,
  b: Vec,
  bend: number,
  width: number,
  ink: Ink,
  seed: number,
): void {
  const length = Math.hypot(b.x - a.x, b.y - a.y) + Math.abs(bend);
  const steps = Math.ceil(length * 1.6);
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const c = along(a, b, bend, t);
    const half = width * Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.06)) ** 0.75;
    for (const side of [-1, 1]) {
      const tear = Math.floor(t * length * 0.16 + side * 0.3);
      const torn = hash2(tear, side, seed) > 0.72 && (t * length * 0.16 + side * 0.3) % 1 < 0.42;
      const reach = torn ? half * 0.4 : half;
      for (let s = 0; s <= reach; s += 0.5) {
        // 잎결은 끝 쪽으로 비스듬히 누워 있다.
        const x = c.x - c.ty * s * side + c.tx * s * 0.55;
        const y = c.y + c.tx * s * side + c.ty * s * 0.55;
        const vein = Math.floor(t * length) % 5 === 0 && s > 1 ? -0.09 : 0;
        const edge = s > reach - 1 ? -0.06 : 0;
        const up = -c.tx * side;
        p.put(x, y, ink, vein + edge + (side < 0 ? 0.05 : -0.07), -c.ty * side * -0.5, -up * -0.5);
      }
    }
    p.put(c.x, c.y, ink, 0.22, 0, -0.5);
  }
}

/** 야자 잎: 휜 줄기에서 가는 잎이 아래로 늘어진다. */
export function palmFrond(
  p: Plate,
  a: Vec,
  b: Vec,
  bend: number,
  leaf: number,
  ink: Ink,
  seed: number,
): void {
  const steps = Math.ceil((Math.hypot(b.x - a.x, b.y - a.y) + bend) * 0.75);
  for (let i = 2; i <= steps; i += 1) {
    const t = i / steps;
    const c = along(a, b, bend, t);
    p.put(c.x, c.y, ink, 0.18, 0, -0.7);
    // 긴 잎은 사이가 벌어져야 깃털이 아니라 야자로 읽힌다.
    if (leaf > 10 && i % 3 === 0) continue;
    const reach =
      leaf * Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.12)) * (0.8 + hash2(i, 1, seed) * 0.35);
    for (const side of [-1, 1]) {
      for (let s = 0; s < reach; s += 1) {
        const f = s / reach;
        const x = c.x + c.tx * s * 0.5 + side * s * 0.22 * (1 - f);
        const y = c.y + c.ty * s * 0.2 + s * (side < 0 ? 0.55 : 0.85) + f * f * 2;
        p.put(
          x,
          y,
          ink,
          (i % 2 ? 0.05 : -0.07) - f * 0.16 + (side < 0 ? 0.06 : 0),
          0,
          -0.3 + f * 0.5,
        );
      }
    }
  }
}

/** 땅에서 부채처럼 솟는 풀포기. */
export function tuft(p: Plate, x: number, y: number, size: number, ink: Ink, seed: number): void {
  const blades = Math.round(size * 0.9) + 4;
  for (let i = 0; i < blades; i += 1) {
    const f = i / (blades - 1) - 0.5;
    const reach = size * (0.65 + hash2(i, 2, seed) * 0.45);
    const tip = { x: x + f * reach * 2.1, y: y - reach * (1 - Math.abs(f) * 0.95) };
    const bend = Math.abs(f) * reach * 0.5;
    const steps = Math.ceil(reach * 1.3);
    for (let k = 0; k <= steps; k += 1) {
      const t = k / steps;
      const c = along({ x: x + f * 3, y }, tip, bend, t);
      const tone = t * 0.2 - 0.14 + (i % 3) * 0.05;
      p.put(c.x, c.y, ink, tone, f, -0.5);
      if (t < 0.7) p.put(c.x + 1, c.y, ink, tone - 0.08, f, -0.2);
    }
  }
}

/** 잎 뭉치로 된 덤불. 공 모양 방향을 따라 볕 드는 쪽이 갈린다. */
export function bush(
  p: Plate,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  ink: Ink,
  seed: number,
): void {
  // 잎 사이로 벽이 비치지 않게 어두운 속을 먼저 채운다.
  p.ball(cx, cy, rx * 0.86, ry * 0.86, { ...ink, tone: ink.tone - 0.16 });
  const count = Math.round(rx * ry * 0.42);
  for (let i = 0; i < count; i += 1) {
    // 안쪽부터 바깥 순서로, 아래에서 위로 겹친다.
    const angle = hash2(i, 1, seed) * Math.PI * 2;
    const r = Math.sqrt(hash2(i, 2, seed));
    const nx = Math.cos(angle) * r;
    const ny = Math.sin(angle) * r;
    const x = Math.round(cx + nx * rx);
    const y = Math.round(cy + ny * ry);
    const tone = (hash2(i, 3, seed) - 0.5) * 0.16;
    p.put(x, y, ink, tone + 0.05, nx * 0.9, ny * 0.9);
    p.put(x + 1, y, ink, tone, nx * 0.9, ny * 0.9);
    p.put(x, y + 1, ink, tone - 0.08, nx * 0.9, ny * 0.9);
    p.put(x + 1, y + 1, ink, tone - 0.12, nx * 0.9, ny * 0.9);
    if (i % 3 === 0) p.put(x + 2, y, ink, tone, nx * 0.9, ny * 0.9);
  }
}

/** 위에서 늘어진 덩굴. */
export function vine(p: Plate, x: number, y: number, length: number, ink: Ink, seed: number): void {
  for (let i = 0; i < length; i += 1) {
    const px = x + Math.round(Math.sin(i * 0.21 + seed) * 1.2);
    p.put(px, y + i, ink, -0.1);
    if ((i + seed) % 3 !== 0) continue;
    const side = hash2(i, 5, seed) > 0.5 ? 1 : -1;
    const big = hash2(i, 6, seed) > 0.4;
    p.put(px + side, y + i, ink, 0.08, 0, -0.5);
    p.put(px + side * 2, y + i, ink, 0.12, 0, -0.5);
    if (big) p.put(px + side * 2, y + i + 1, ink, -0.02);
  }
}
