// 구운 그림 한 겹. 그려진 네모만 잘라 두어 겹칠 때 빈 곳을 옮기지 않는다.
import { lightInBands, type Rig } from "../raster/light";
import type { Plate } from "../raster/plate";
import { finish } from "../raster/steps";
import { toCanvas } from "../raster/surface";

export interface Layer {
  /** 아무것도 그리지 않은 겹은 null. */
  image: HTMLCanvasElement | null;
  x: number;
  y: number;
}

/** (ox, oy)는 그림판이 무대 어디에 놓이는지다. */
export function* bakeLayerInBands(plate: Plate, rig: Rig, ox = 0, oy = 0): Generator<void, Layer> {
  const { x, y, w, h, rgba } = yield* lightInBands(plate, rig, ox, oy);
  return { image: w > 0 && h > 0 ? toCanvas(rgba, w, h) : null, x: x + ox, y: y + oy };
}

export const bakeLayer = (...plate: Parameters<typeof bakeLayerInBands>): Layer =>
  finish(bakeLayerInBands(...plate));

export function drawLayer(ctx: CanvasRenderingContext2D, { image, x, y }: Layer, dx = 0, dy = 0) {
  if (image) ctx.drawImage(image, x + dx, y + dy);
}
