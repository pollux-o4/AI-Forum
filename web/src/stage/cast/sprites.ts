// 배우와 객석 스프라이트. 자세별로 한 번만 그리고 빛을 칠해 보관한다.
import type { CharacterActionState, VenueTheme } from "../../protocol/forum";
import { lightPlate, type Rig } from "../raster/light";
import { Plate } from "../raster/plate";
import { PixelSurface, type RGB, toCanvas } from "../raster/surface";
import { type ActorPose, type CharacterVariantId, drawFigure, FIGURE } from "./figure";

const spriteCache = new Map<string, HTMLCanvasElement>();

/** 시각과 상태에서 자세를 고른다. offset은 배우마다 박자를 어긋나게 한다. */
export function poseAt(
  variant: CharacterVariantId,
  venue: VenueTheme,
  state: CharacterActionState,
  seated: boolean,
  walking: boolean,
  t: number,
  offset: number,
): ActorPose {
  const beat = Math.floor(t * 4 + offset) & 3;
  const speaking = state === "speaking" && !walking;
  return {
    variant,
    venue,
    seated,
    stride: walking ? Math.floor(t * 9) & 3 : null,
    speaking,
    rebutting: state === "rebuttal_ready" && !walking,
    mouthOpen: speaking && beat % 2 === 0,
    blink: beat === 3 && Math.floor(t * 0.5 + offset) % 4 === 0,
    gesture: ((beat >> 1) & 1) as 0 | 1,
  };
}

/** 빛 드는 쪽 가장자리에 한 줄 밝은 테를 둘러 배경에서 떼어 놓는다. */
function addRim(rgba: Uint8ClampedArray, w: number, h: number, light: RGB): void {
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && rgba[(y * w + x) * 4 + 3] > 0;
  const edges: number[] = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (solid(x, y) && (!solid(x - 1, y) || !solid(x, y - 1))) edges.push((y * w + x) * 4);
    }
  }
  for (const i of edges) {
    for (let c = 0; c < 3; c += 1) rgba[i + c] += (light[c] - rgba[i + c]) * 0.42;
  }
}

export function getActorSprite(pose: ActorPose, rig: Rig): HTMLCanvasElement {
  const key = Object.values(pose).join("|");
  let sprite = spriteCache.get(key);
  if (!sprite) {
    const plate = new Plate(FIGURE.w, FIGURE.h);
    drawFigure(plate, pose);
    const rgba = lightPlate(plate, rig);
    addRim(rgba, FIGURE.w, FIGURE.h, rig.key.color);
    sprite = toCanvas(rgba, FIGURE.w, FIGURE.h);
    spriteCache.set(key, sprite);
  }
  return sprite;
}

export interface AudiencePose {
  lift: number;
  /** 박수 치는 손의 높이. 박수를 치지 않으면 null. */
  hand: number | null;
}

export const AUDIENCE_ORIGIN = { x: 16, y: 14 } as const;
const IDLE: AudiencePose = { lift: 0, hand: null };

export function audiencePoseAt(clapping: boolean, variant: number, t: number): AudiencePose {
  if (!clapping) return IDLE;
  return {
    lift: Math.round(Math.abs(Math.sin(t * 7 + variant * 1.4)) * -2),
    hand: -1 - Math.round(Math.sin(t * 10 + variant) * 2),
  };
}

/** 뒷모습 실루엣. 무대 쪽 위 가장자리에만 빛이 걸린다. */
export function bakeAudienceSprite(
  look: { base: RGB; rim: RGB; seat: RGB; variant: number },
  pose: AudiencePose,
): HTMLCanvasElement {
  const { base, rim, seat, variant } = look;
  const surf = new PixelSurface(32, 44);
  const cx = AUDIENCE_ORIGIN.x;
  const y = AUDIENCE_ORIGIN.y + pose.lift;
  const headR = 5 + (variant % 2) * 0.6;

  surf.fillEllipse(cx, y + 15, 10.5, 9, base);
  surf.fillRect(cx - 10, y + 15, 21, 28, base);
  surf.fillEllipse(cx, y + 2, headR, headR + 1, base);
  if (variant % 5 === 1) surf.fillEllipse(cx + 1, y - 5, 3.4, 2.8, base);
  if (variant % 5 === 2) surf.fillRect(cx - 6, y + 1, 13, 9, base);
  if (variant % 5 === 3) {
    surf.fillRect(cx - 8, y - 2, 17, 2, base);
    surf.fillRect(cx - 4, y - 6, 9, 4, base);
  }
  if (pose.hand !== null) {
    for (const hx of [cx - 9, cx + 7]) surf.fillRect(hx, y + pose.hand, 3, 8 - pose.hand, base);
  }
  // 윤곽의 윗면만 따라 빛을 건다. 한쪽 어깨는 어둡게 두어 띠처럼 보이지 않게 한다.
  for (let x = 1; x < 31; x += 1) {
    for (let py = 1; py < 30; py += 1) {
      if (!surf.getPx(x, py)[3] || surf.getPx(x, py - 1)[3]) continue;
      const strength = x < cx + 4 ? 215 : 80;
      surf.setPx(x, py, rim, strength);
      if (x < cx && py < y + 8) surf.setPx(x, py + 1, rim, strength * 0.35);
      break;
    }
  }
  const seatTop = AUDIENCE_ORIGIN.y + 15;
  surf.fillRect(cx - 12, seatTop, 25, 29, seat);
  surf.fillRect(cx - 11, seatTop - 1, 23, 1, seat);
  surf.fillRect(cx - 11, seatTop - 1, 16, 1, rim, 90);
  return surf.commit();
}
