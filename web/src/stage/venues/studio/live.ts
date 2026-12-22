// 바다의 반짝임, 배와 새, 잉어와 꽃가루.
import { hash2, type LayerBrush, LOGICAL_W, type RGB, wrap } from "../../raster/surface";
import type { Plane } from "../venue";
import { HORIZON, pane, SUN_X } from "./layout";

export function live(brush: LayerBrush, plane: Plane, t: number, density: number): void {
  if (plane === "back") {
    const beat = Math.floor(t * 3);
    for (let i = 0; i < 26; i += 1) {
      const y = HORIZON + 1 + Math.floor(hash2(i, 1, 70) * 24);
      const reach = 7 + (y - HORIZON) * 0.9;
      const x = Math.round(SUN_X + (hash2(i, beat + i, 71) - 0.5) * 2 * reach);
      if (pane(x) > 2) brush.fillRect(x, y, 2 + (i % 3), 1, [255, 246, 214]);
    }
    const boat = Math.round(wrap(t * 1.4 + 40, 560)) - 40;
    if (pane(boat) > 1) {
      brush.fillRect(boat - 5, 109, 11, 2, [92, 58, 66]);
      for (let i = 0; i < 8; i += 1)
        brush.fillRect(boat, 108 - i, 6 - Math.ceil(i * 0.7), 1, [255, 236, 200]);
    }
    for (let i = 0; i < 3; i += 1) {
      const x = Math.round(wrap(t * 7 + i * 13, 620)) - 60;
      const y = 74 + i * 4 + Math.round(Math.sin(t * 0.7 + i) * 3);
      const up = Math.floor(t * 4 + i) % 3 === 0 ? 1 : 0;
      brush.fillRect(x - 2, y - up, 2, 1, [104, 78, 96]);
      brush.setPx(x, y, [104, 78, 96]);
      brush.fillRect(x + 1, y - up, 2, 1, [104, 78, 96]);
    }
    return;
  }
  if (plane === "prop") {
    // 수반을 오가는 잉어.
    for (let i = 0; i < 6; i += 1) {
      const speed = 5 + hash2(i, 2, 77) * 5;
      const way = i % 2 ? 1 : -1;
      const x = Math.round(wrap(hash2(i, 1, 77) * 560 + way * t * speed, 540)) - 30;
      const y = 218 + Math.round(hash2(i, 3, 77) * 11 + Math.sin(t * 0.8 + i) * 1.4);
      const body: RGB = i % 3 === 0 ? [240, 226, 196] : [228, 112, 58];
      const tail = Math.floor(t * 4 + i) % 2;
      brush.fillRect(x - 4, y, 8, 2, body);
      brush.fillRect(x - 3, y - 1, 5, 1, body);
      brush.fillRect(x - way * 6 - 1, y + tail, 2, 1, body);
      brush.fillRect(x - 1, y, 3, 1, i % 3 === 0 ? [222, 98, 52] : [250, 226, 190]);
    }
    return;
  }
  for (let i = 0; i < 26 * density; i += 1) {
    const x = wrap(hash2(i, 1, 93) * LOGICAL_W + t * (2 + (i % 4)), LOGICAL_W);
    const y = 70 + wrap(hash2(i, 2, 93) * 130 + Math.sin(t * 0.5 + i) * 6, 130);
    if (Math.sin(t * 0.8 + i * 2.1) > 0) brush.setPx(x, y, [255, 238, 184], 200);
  }
}
