// 전철과 김, 비.
import { hash2, type LayerBrush, LOGICAL_W, type RGB, wrap } from "../../raster/surface";
import type { Plane } from "../venue";

/** 양쪽 건물 사이로 트인 폭. */
const ALLEY = { x0: 84, x1: 396 } as const;

export function live(brush: LayerBrush, plane: Plane, t: number, density: number): void {
  if (plane === "back") {
    // 고가 위를 지나는 전철.
    const x = Math.round(wrap(t * 74, 1300)) - 420;
    // 양쪽 건물 뒤로 지나가도록 가려지는 만큼 잘라 그린다.
    const box = (bx: number, y: number, w: number, h: number, c: RGB) => {
      const from = Math.max(bx, ALLEY.x0);
      const to = Math.min(bx + w, ALLEY.x1);
      if (to > from) brush.fillRect(from, y, to - from, h, c);
    };
    for (let car = 0; car < 4; car += 1) {
      const cx = x + car * 98;
      box(cx, 74, 95, 22, [28, 30, 56]);
      box(cx, 74, 95, 2, [82, 84, 124]);
      box(cx, 91, 95, 2, [214, 74, 132]);
      for (let i = 0; i < 6; i += 1) {
        box(cx + 5 + i * 15, 79, 11, 8, [255, 214, 138]);
        box(cx + 5 + i * 15, 85, 11, 2, [220, 142, 86]);
        if ((i + car) % 3 !== 0) box(cx + 9 + i * 15, 82, 3, 5, [70, 44, 66]);
      }
    }
    return;
  }
  if (plane === "prop") {
    // 국숫집에서 오르는 김.
    for (let i = 0; i < 9; i += 1) {
      const age = wrap(t * 0.35 + i / 9, 1);
      const px = Math.round(44 + Math.sin(i * 2 + age * 5) * 5 + age * 12);
      const size = 2 + Math.floor(age * 5);
      brush.fillRect(
        px,
        Math.round(128 - age * 34),
        size,
        Math.max(2, size - 1),
        [210, 180, 200],
        70 * (1 - age),
      );
    }
    return;
  }
  for (let i = 0; i < 70 * density; i += 1) {
    const near = i % 4 === 0;
    const fall = (near ? 300 : 220) * t;
    const y = wrap(hash2(i, 2, 97) * 240 + fall, 236) - 8;
    const x = wrap(hash2(i, 1, 97) * 520 - y * 0.22, 500) - 10;
    const h = near ? 7 : 4;
    brush.fillRect(x, y, 1, h, near ? [178, 196, 232] : [112, 118, 172], near ? 130 : 110);
    brush.fillRect(
      x - 1,
      y + h,
      1,
      h - 2,
      near ? [178, 196, 232] : [112, 118, 172],
      near ? 130 : 110,
    );
  }
  for (let i = 0; i < 16 * density; i += 1) {
    const beat = Math.floor(t * 6 + i * 0.7);
    const x = Math.floor(hash2(i, beat, 98) * LOGICAL_W);
    const y = 160 + Math.floor(hash2(i, beat, 99) * 48);
    brush.fillRect(x - 1, y, 3, 1, [150, 150, 206], 170);
  }
}
