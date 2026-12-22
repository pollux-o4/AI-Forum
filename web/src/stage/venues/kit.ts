// 장소가 달라도 자리와 모양이 같은 것: 전광판, 객석, 연단 윗면, 연사 조명.
import type { Rig } from "../raster/light";
import type { Ink, Plate, Texture } from "../raster/plate";
import { makeRamp, type RGB } from "../raster/surface";
import type { AudienceMember, Plane, ScreenStyle, Swayer } from "./venue";

/** 전광판이 걸리는 자리. 글자 층도 이 네모에 맞춘다. */
const SCREEN = { x: 170, y: 30, w: 140, h: 56 } as const;

/** wave는 왼쪽·오른쪽·가운데 파형 색. */
export function hangScreen(look: { accent: string; background: RGB; wave: string }): ScreenStyle {
  const [left, right, middle] = makeRamp(look.wave);
  return { ...SCREEN, ...look, wave: [left, right, middle] };
}

export function sway(
  plane: Plane,
  root: Swayer["root"],
  [x, y, w, h]: readonly [x: number, y: number, w: number, h: number],
  amp: number,
  phase: number,
  paint: Swayer["paint"],
): Swayer {
  return { plane, root, x, y, w, h, amp, phase, paint };
}

/** 연사에게 드는 빛. 연사는 늘 가까이 있어 공기색에 물들지 않는다. */
export function castLight(ambient: number, key: Rig["key"], lamps: Rig["lamps"] = []): Rig {
  return {
    ambient: () => ambient,
    sky: 0.1,
    key,
    lamps,
    haze: { color: [0, 0, 0], amount: () => 0 },
  };
}

/** 위아래 폭이 다른 네모. */
export function trapezoid(
  p: Plate,
  top: readonly [x0: number, x1: number, y: number],
  foot: readonly [x0: number, x1: number, y: number],
  ink: Ink,
  texture?: Texture,
): void {
  p.poly(
    [
      { x: top[0], y: top[2] },
      { x: top[1], y: top[2] },
      { x: foot[1], y: foot[2] },
      { x: foot[0], y: foot[2] },
    ],
    ink,
    texture,
  );
}

/** 연단 윗면에 선 마이크. */
export function microphone(p: Plate, stand: Ink, head: Ink): void {
  p.line({ x: 136, y: 160 }, { x: 133, y: 153 }, stand);
  p.rect(131, 151, 3, 3, head);
}

/** 사슬에 매달린 전광판. 화면 안쪽은 글자가 얹히도록 어둡고 고르게 둔다. */
export function paintBoard(p: Plate, s: ScreenStyle, frame: Ink): void {
  const { x, y, w, h } = s;
  for (const chain of [x + 16, x + w - 17]) {
    for (let cy = 0; cy < y - 4; cy += 1) {
      p.put(chain, cy, frame, cy % 4 < 2 ? 0.1 : -0.15);
      if (cy % 4 < 2) p.put(chain + 1, cy, frame, -0.1);
    }
  }
  const body = { ...frame, z: frame.z - 0.01 };
  p.rect(x - 5, y - 5, w + 10, h + 10, body, (px, py, o) => {
    const left = px - x + 5;
    const top = py - y + 5;
    const right = x + w + 4 - px;
    const bottom = y + h + 4 - py;
    const depth = Math.min(left, top, right, bottom);
    if (depth === top) o.ny = -0.7;
    else if (depth === bottom) o.ny = 0.7;
    else o.nx = depth === left ? -0.7 : 0.7;
    if (depth > 2) {
      o.nx *= -1;
      o.ny *= -1;
      o.tone = -0.06;
    }
    if (depth === 2) o.tone = 0.14;
  });
  p.rect(x, y, w, h, { ramp: [s.background], tone: 0, z: frame.z, unlit: true });
  for (const cx of [x - 3, x + w + 2]) {
    for (const cy of [y - 3, y + h + 2]) p.ball(cx, cy, 3, 3, { ...body, tone: body.tone + 0.18 });
  }
}

interface CrowdLook {
  rows: readonly {
    y: number;
    from: number;
    gap: number;
    count: number;
    /** 몸, 빛 걸린 가장자리, 의자 색. */
    colors: string;
  }[];
  aisle: readonly [number, number];
}

/** 가운데 통로를 비운 객석. */
export function seatCrowd({ rows, aisle }: CrowdLook): AudienceMember[] {
  return rows.flatMap(({ y, from, gap, count, colors }, row) => {
    const [base, rim, seat] = makeRamp(colors);
    return Array.from({ length: count }, (_, i): AudienceMember => {
      const x = from + i * gap + ((i * 7 + row * 3) % 5) - 2;
      const arc = Math.round(((x - 240) / 240) ** 2 * 6);
      const claps = (i + row) % 5 === 2 ? "always" : i % 3 === 1 ? "never" : "on_applause";
      return { x, y: y + arc + ((i * 5) % 3), base, rim, seat, variant: i + row * 2, claps };
    }).filter((member) => member.x < aisle[0] || member.x > aisle[1]);
  });
}
