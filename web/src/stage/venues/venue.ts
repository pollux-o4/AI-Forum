// 장소 전략의 계약. 장소마다 그림과 조명 수치만 다르고, 굽고 겹치는 순서는 VenueScene이 정한다.
import type { VenueTheme } from "../../protocol/forum";
import type { Rig } from "../raster/light";
import type { Plate, Vec } from "../raster/plate";
import type { LayerBrush, RGB } from "../raster/surface";

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ScreenStyle extends Rect {
  accent: string;
  background: RGB;
  wave: readonly [RGB, RGB, RGB];
}

export interface AudienceMember {
  x: number;
  y: number;
  base: RGB;
  rim: RGB;
  seat: RGB;
  variant: number;
  claps: "always" | "on_applause" | "never";
}

/** 공기 중에 보이는 빛줄기. top은 빛이 들어오는 변, slide는 바닥까지 가는 동안 밀리는 거리. */
export interface Shaft {
  top: readonly [Vec, Vec];
  slide: Vec;
  color: RGB;
  strength: number;
}

/** 등불 둘레의 빛무리. */
export interface Halo {
  x: number;
  y: number;
  radius: number;
  color: RGB;
  flicker?: boolean;
}

export type Plane = "back" | "prop" | "front";

/** 바람에 흔들리는 것. 한 장을 구운 뒤 매달린(또는 뿌리내린) 끝에서 멀수록 크게 민다. */
export interface Swayer extends Rect {
  plane: Plane;
  root: "top" | "bottom";
  amp: number;
  phase: number;
  paint(plate: Plate): void;
}

export interface Venue {
  id: VenueTheme;
  rig: Rig;
  screen: ScreenStyle;
  audience: readonly AudienceMember[];
  shafts: readonly Shaft[];
  halos: readonly Halo[];
  /** 발언자를 따라가는 조명. */
  spot: { x: number; color: RGB };
  /** 연사 옷과 얼굴에 드는 빛. */
  castRig: Rig;
  swayers: readonly Swayer[];
  /** 배경과 바닥 한 장. 비어 있는 픽셀이 없어야 한다. */
  paintSet(plate: Plate): void;
  /** 배경에서 움직이는 것보다 앞에 걸린 전광판. */
  paintBoard(plate: Plate): void;
  paintPodium(plate: Plate): void;
  paintDesk(plate: Plate): void;
  /** 눈앞의 어두운 실루엣. */
  paintFront(plate: Plate): void;
  /** 물결·불꽃·비처럼 매 프레임 몇 픽셀만 바뀌는 것. */
  live(brush: LayerBrush, plane: Plane, t: number, density: number): void;
}

/** 0..1로 흐르는 값을 음수에서도 안전하게 감는다. */
export function wrap(value: number, period: number): number {
  return ((value % period) + period) % period;
}

interface CrowdLook {
  rows: readonly {
    y: number;
    from: number;
    gap: number;
    count: number;
    base: RGB;
    rim: RGB;
    seat: RGB;
  }[];
  aisle: readonly [number, number];
}

/** 가운데 통로를 비운 객석. */
export function seatCrowd({ rows, aisle }: CrowdLook): AudienceMember[] {
  return rows.flatMap(({ y, from, gap, count, base, rim, seat }, row) =>
    Array.from({ length: count }, (_, i): AudienceMember => {
      const x = from + i * gap + ((i * 7 + row * 3) % 5) - 2;
      const arc = Math.round(((x - 240) / 240) ** 2 * 6);
      const claps = (i + row) % 5 === 2 ? "always" : i % 3 === 1 ? "never" : "on_applause";
      return { x, y: y + arc + ((i * 5) % 3), base, rim, seat, variant: i + row * 2, claps };
    }).filter((member) => member.x < aisle[0] || member.x > aisle[1]),
  );
}
