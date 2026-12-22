// 바람에 흔들리는 겹. 모두 같은 돌풍을 읽고, 매달린 끝에서 멀수록 크게 밀린다.

import type { Rig } from "../raster/light";
import { Plate } from "../raster/plate";
import { bakeLayer } from "../render/layer";
import type { Plane, Swayer } from "./venue";

/** 같은 만큼 밀리는 줄을 묶는 단위. */
const SWAY_STEP = 3;

export class SwayLayer {
  readonly plane: Plane;
  private readonly image: HTMLCanvasElement | null;
  private readonly x: number;
  private readonly y: number;

  constructor(
    private readonly swayer: Swayer,
    rig: Rig,
  ) {
    const plate = new Plate(swayer.w, swayer.h);
    swayer.paint(plate);
    const { image, x, y } = bakeLayer(plate, rig, swayer.x, swayer.y);
    this.plane = swayer.plane;
    this.image = image;
    this.x = x;
    this.y = y;
  }

  /** 밀리는 거리는 뿌리에서 끝까지 한 방향으로만 커지므로, 거리가 같은 줄을 한 번에 옮긴다. */
  draw(ctx: CanvasRenderingContext2D, t: number, still: boolean): void {
    const { image, x, y } = this;
    if (!image) return;
    if (still) {
      ctx.drawImage(image, x, y);
      return;
    }
    const { amp, phase, root, h } = this.swayer;
    const gust =
      Math.sin(t * 0.9 - this.swayer.x * 0.012 + phase * 0.3) + Math.sin(t * 1.7 + phase) * 0.35;
    const shift = (row: number) => {
      const reach = root === "top" ? row / h : 1 - row / h;
      return Math.round(gust * amp * reach * reach);
    };
    const inset = y - this.swayer.y;
    let from = 0;
    let dx = shift(inset - (inset % SWAY_STEP));
    const flush = (to: number) => {
      const rows = to - from;
      ctx.drawImage(image, 0, from, image.width, rows, x + dx, y + from, image.width, rows);
      from = to;
    };
    for (let row = SWAY_STEP - (inset % SWAY_STEP); row < image.height; row += SWAY_STEP) {
      const next = shift(inset + row);
      if (next === dx) continue;
      flush(row);
      dx = next;
    }
    flush(image.height);
  }
}
