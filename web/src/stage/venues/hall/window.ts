// 아치창과 창밖 풍경.
import { insideArch } from "../../raster/masonry";
import { blotch, type Ink, type Plate } from "../../raster/plate";
import { hash2, wrap } from "../../raster/surface";
import { onMullion, SPRING, WINDOW } from "./daylight";
import { INK, SKY, STONE } from "./palette";

export function paintSky(p: Plate): void {
  const ink: Ink = { ramp: SKY, tone: 0, z: 1, unlit: true };
  p.rect(WINDOW.cx - WINDOW.r, WINDOW.top, WINDOW.r * 2, WINDOW.foot, ink, (x, y, o) => {
    o.skip = !insideArch(x, y, WINDOW.cx, WINDOW.top, WINDOW.r, WINDOW.foot);
    const glow = 1 - Math.hypot((x - 176) / 190, (y - 62) / 120);
    const cloud = blotch(x, y * 3.2, 30, 3) > 0.58 ? 0.12 : 0;
    o.tone = 0.36 + glow * 0.62 + cloud;
  });
  // 먼 도시. 멀수록 하늘색에 가깝다.
  const layers: { tone: number; base: number; seed: number; step: number }[] = [
    { tone: 0.34, base: 96, seed: 5, step: 13 },
    { tone: 0.12, base: 110, seed: 9, step: 17 },
  ];
  for (const { tone, base, seed, step } of layers) {
    for (let x = 124; x < 356; x += 1) {
      const id = Math.floor(x / step);
      const inner = (x % step) / step - 0.5;
      let top = base - hash2(id, 1, seed) * 20;
      if (hash2(id, 2, seed) > 0.62) top -= 15 * Math.sqrt(Math.max(0, 1 - (inner * 2) ** 2));
      if (hash2(id, 3, seed) > 0.72 && Math.abs(inner) < 0.09) top -= 22;
      p.rect(
        x,
        Math.round(top),
        1,
        WINDOW.foot - Math.round(top),
        { ...ink, tone },
        (px, py, o) => {
          o.skip = !insideArch(px, py, WINDOW.cx, WINDOW.top, WINDOW.r, WINDOW.foot);
          // 거리의 먼지가 아래쪽부터 볕을 머금는다.
          o.tone = Math.max(0, (py - 104) / 60);
          if (tone < 0.2 && py > top + 4 && px % 4 === 1 && py % 5 === 0) {
            if (hash2(px, py, seed) > 0.78) o.tone = 0.6;
          }
        },
      );
    }
  }
}

export function paintWindow(p: Plate): void {
  const iron: Ink = { ramp: INK, tone: 0.72, z: 0.9, unlit: true };
  const stone: Ink = { ramp: STONE, tone: 0.2, z: 0.68 };
  for (let y = 0; y < 150; y += 1) {
    for (let x = 100; x < 380; x += 1) {
      const inside = insideArch(x, y, WINDOW.cx, WINDOW.top, WINDOW.r, WINDOW.foot);
      if (inside) {
        if (onMullion(x, y)) p.put(x, y, iron);
        continue;
      }
      if (!insideArch(x, y, WINDOW.cx, WINDOW.top - 9, WINDOW.r + 9, WINDOW.foot + 6)) continue;
      // 아치돌: 중심을 향해 쐐기처럼 놓인다.
      const angle = Math.atan2(y - SPRING, x - WINDOW.cx);
      const joint = y < SPRING ? wrap(angle * 11, 1) < 0.09 : wrap(y, 13) < 1;
      const edge = insideArch(x, y, WINDOW.cx, WINDOW.top - 2, WINDOW.r + 2, WINDOW.foot + 1);
      const tone = (hash2(Math.floor(angle * 11), 2, 3) - 0.5) * 0.12;
      p.put(x, y, stone, joint ? -0.16 : tone + (edge ? 0.26 : 0.08), -Math.cos(angle) * 0.4, 0.2);
    }
  }
  p.ledge(WINDOW.cx - WINDOW.r - 8, WINDOW.foot, (WINDOW.r + 8) * 2, 5, {
    ...stone,
    tone: 0.42,
    z: 0.64,
  });
}
