// 건축 재질 화가: 벽돌·마루·벨벳·기둥. 이음매는 일부만 그려 면이 조용하게 남는다.
import { blotch, type Ink, type Plate, type Vec } from "./plate";
import { hash2 } from "./surface";

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 돌·벽돌 벽. */
export function stoneWall(
  p: Plate,
  box: Box,
  ink: Ink,
  brick: { w: number; h: number; seed: number; joints?: number },
): void {
  const joints = brick.joints ?? 0.62;
  p.rect(box.x, box.y, box.w, box.h, ink, (x, y, o) => {
    const row = Math.floor(y / brick.h);
    const jitter = Math.floor(hash2(row, 3, brick.seed) * brick.w);
    const col = Math.floor((x + jitter) / brick.w);
    const inX = (((x + jitter) % brick.w) + brick.w) % brick.w;
    const inY = ((y % brick.h) + brick.h) % brick.h;
    const id = hash2(col, row, brick.seed);
    o.tone = (id - 0.5) * 0.13 + (blotch(x, y, 34, brick.seed + 1) - 0.5) * 0.2;
    if (id < joints) {
      if (inY === 0) o.tone -= 0.17;
      else if (inX === 0) o.tone -= 0.15;
      else if (inY === 1) {
        o.tone += 0.07;
        o.ny = -0.4;
      }
    }
  });
}

/** 관객 쪽으로 뻗는 마루. 널이 소실점으로 모여 깊이가 생긴다. */
export function plankFloor(
  p: Plate,
  box: Box,
  ink: Ink,
  opts: { vanish: Vec; board: number; seed: number; z1: number; sheen?: number },
): void {
  const { vanish, board, seed, z1 } = opts;
  const far = ink.z;
  for (let y = box.y; y < box.y + box.h; y += 1) {
    const v = (y - box.y) / box.h;
    const spread = (y - vanish.y) / (box.y + box.h - vanish.y);
    const row: Ink = { ...ink, z: far + (z1 - far) * v };
    for (let x = box.x; x < box.x + box.w; x += 1) {
      const u = (x - vanish.x) / spread / board + 100;
      const lane = Math.floor(u);
      const cell = Math.log(1 + v * 3) * 3.2 + hash2(lane, 1, seed) * 3;
      const plank = Math.floor(cell);
      let tone = (hash2(lane, plank, seed) - 0.5) * 0.15;
      if ((u - lane) * board * spread < 1) tone -= 0.15;
      else if ((cell - plank) * 9 < 0.55) tone -= 0.13;
      tone += (blotch(x, y * 3, 40, seed) - 0.5) * 0.12;
      p.put(x, y, row, tone, 0, -(opts.sheen ?? 0.75));
    }
  }
}

/** 주름진 벨벳. gather는 끈으로 묶인 높이(0..1)로, 그 아래는 다시 퍼진다. */
export function drape(
  p: Plate,
  box: Box,
  ink: Ink,
  opts: { side: "left" | "right"; gather: number; pinch: number; folds: number; seed: number },
): void {
  const { side, gather, pinch, folds, seed } = opts;
  for (let y = 0; y < box.h; y += 1) {
    const v = y / box.h;
    const d = v < gather ? v / gather : 1 - ((v - gather) / (1 - gather)) * 0.45;
    const width = box.w * (1 - pinch * d ** 2.2);
    for (let i = 0; i < width; i += 1) {
      const u = i / width;
      const wave =
        u * folds * Math.PI * 2 +
        Math.sin(v * 5 + seed) * 0.5 +
        hash2(Math.floor(u * folds), 1, seed);
      const slope = Math.cos(wave);
      const x = side === "left" ? box.x + i : box.x + box.w - 1 - i;
      const deep = Math.sin(wave) < -0.55 ? -0.2 : 0;
      const nx = slope * 0.75 * (side === "left" ? 1 : -1);
      p.put(x, box.y + y, ink, deep + Math.sin(wave) * 0.07, nx, 0.05);
    }
  }
}

/** 받침과 머리가 있는 둥근 기둥. */
export function column(p: Plate, x: number, y0: number, y1: number, r: number, ink: Ink): void {
  p.tube({ x, y: y0 }, { x, y: y1 }, r, r, ink, (px, py, o) => {
    const flute = Math.round(px - x + r) % 3 === 0 ? -0.08 : 0;
    o.tone = flute + (blotch(px, py, 18, 7) - 0.5) * 0.1;
  });
  for (const [y, grow, h] of [
    [y0, 4, 3],
    [y0 + 3, 2, 3],
    [y1 - 6, 2, 3],
    [y1 - 3, 4, 4],
  ] as const) {
    p.ledge(x - r - grow, y, (r + grow) * 2 + 1, h, {
      ...ink,
      tone: ink.tone + 0.05,
      z: ink.z - 0.01,
    });
  }
}

/** 반원 아치 안쪽인지. 창문과 문틀이 같은 모양을 쓴다. */
export function insideArch(
  x: number,
  y: number,
  cx: number,
  top: number,
  r: number,
  foot: number,
): boolean {
  if (y >= foot || Math.abs(x - cx) > r) return false;
  const spring = top + r;
  return y >= spring || (x - cx) ** 2 + (y - spring) ** 2 <= r * r;
}
