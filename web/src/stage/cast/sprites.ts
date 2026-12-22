// 배우 스프라이트. 자세별로 한 번만 그리고 빛을 칠해 보관한다.
import type { CharacterActionState, VenueTheme } from "../../protocol/forum";
import { lightPlate, type Rig } from "../raster/light";
import { Plate } from "../raster/plate";
import { type RGB, toCanvas } from "../raster/surface";
import type { Layer } from "../render/layer";
import { drawFigure, FIGURE } from "./figure";
import type { ActorPose, CharacterVariantId } from "./pose";

const spriteCache = new Map<string, Layer>();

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

export function getActorSprite(pose: ActorPose, rig: Rig): Layer {
  const key = Object.values(pose).join("|");
  let sprite = spriteCache.get(key);
  if (!sprite) {
    const plate = new Plate(FIGURE.w, FIGURE.h);
    drawFigure(plate, pose);
    const { x, y, w, h, rgba } = lightPlate(plate, rig);
    addRim(rgba, w, h, rig.key.color);
    sprite = { image: toCanvas(rgba, w, h), x, y };
    spriteCache.set(key, sprite);
  }
  return sprite;
}
