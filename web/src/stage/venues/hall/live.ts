// 촛불과 볕에 뜬 먼지.
import { hash2, type LayerBrush, LOGICAL_W, wrap } from "../../raster/surface";
import type { Plane } from "../venue";

const FLAMES = [
  { x: 48, y: 142 },
  { x: 56, y: 136 },
  { x: 64, y: 142 },
  { x: 438, y: 142 },
  { x: 446, y: 136 },
  { x: 454, y: 142 },
] as const;

export function live(brush: LayerBrush, plane: Plane, t: number, density: number): void {
  if (plane === "prop") {
    for (const [i, { x, y }] of FLAMES.entries()) {
      const tall = hash2(Math.floor(t * 7 + i * 3), i, 5) > 0.45 ? 1 : 0;
      brush.fillRect(x - 1, y - 2, 3, 4, [255, 190, 88]);
      brush.fillRect(x, y - 3 - tall, 1, 4, [255, 226, 150]);
      brush.setPx(x, y, [255, 250, 226]);
    }
  }
  if (plane !== "front") return;
  for (let i = 0; i < 34 * density; i += 1) {
    const drift = t * (2.4 + hash2(i, 3, 91) * 3);
    const x = wrap(hash2(i, 1, 91) * 340 + 120 + Math.sin(t * 0.4 + i) * 7 + drift, LOGICAL_W);
    const y = wrap(hash2(i, 2, 91) * 170 + drift * 0.8, 200);
    if (Math.sin(t * 0.9 + i * 1.7) > -0.1) brush.setPx(x, y, [255, 224, 160], 190);
  }
}
