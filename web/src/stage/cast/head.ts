// 얼굴과 머리 모양. 표정은 눈·눈썹·입 몇 픽셀로만 바꾼다.
import type { Ink, Plate, Vec } from "../raster/plate";
import type { ActorPose } from "./pose";
import { LINEN, type Wardrobe } from "./wardrobe";

const at = (x: number, y: number): Vec => ({ x, y });

export function drawHead(p: Plate, w: Wardrobe, y: number, pose: ActorPose): void {
  const skin: Ink = { ramp: w.skin, tone: 0.3, z: 0.2 };
  const hair: Ink = { ramp: w.hair, tone: 0.2, z: 0.19 };
  const back: Ink = { ...hair, tone: 0.06, z: 0.31 };
  const ink: Ink = { ramp: [w.hair[0]], tone: 0, z: 0.17, unlit: true };

  if (w.hairStyle === "bob") {
    p.ball(32, y + 2, 8.6, 9, back);
    p.rect(24, y + 2, 17, 7, back);
  } else if (w.hairStyle === "long") {
    p.ball(32, y + 1, 9, 9, back);
    p.poly(
      [at(23, y), at(41, y), at(43, y + 18), at(37, y + 21), at(27, y + 21), at(21, y + 18)],
      back,
      (x, _y, o) => {
        o.nx = (x - 32) / 13;
        if (x % 4 === 0) o.tone = 0.09;
      },
    );
  }
  p.tube(at(32.5, y + 6), at(32.5, y + 11), 2.6, 3, { ...skin, tone: 0.1, z: 0.23 });

  // 얼굴: 위가 넓고 턱으로 좁아진다.
  p.poly(
    [
      at(26, y - 5),
      at(39, y - 5),
      at(39.5, y + 2),
      at(37, y + 6),
      at(34, y + 8),
      at(31, y + 8),
      at(28, y + 6),
      at(25.5, y + 2),
    ],
    skin,
    (x, py, o) => {
      o.nx = (x - 32.5) / 9;
      o.ny = (py - y) / 16;
    },
  );
  p.rect(24, y, 2, 3, { ...skin, tone: 0.2 });
  p.rect(39, y, 2, 3, { ...skin, tone: 0.1 });

  if (w.beard) {
    p.poly(
      [at(26, y + 3), at(39, y + 3), at(37, y + 7), at(34, y + 9), at(31, y + 9), at(28, y + 7)],
      { ...hair, tone: 0.14 },
      (x, py, o) => {
        o.skip = py < y + 5 && x > 28 && x < 37;
      },
    );
  }

  for (const x of [29, 35]) {
    if (pose.blink) p.rect(x, y + 2, 2, 1, ink);
    else p.rect(x, y + 1, 2, 2, ink);
    const angry = pose.rebutting ? 1 : 0;
    p.rect(x - (x < 32 ? 1 : 0), y - 2 + (x < 32 ? 0 : angry), 3, 1, { ...ink, ramp: [w.hair[1]] });
    if (angry) p.put(x < 32 ? x + 1 : x + 2, y - 1 - (x < 32 ? 0 : 1), ink);
  }
  p.put(32, y + 3, { ...skin, tone: 0.06 });
  p.put(28, y + 4, { ...skin, tone: 0.2 });
  const mouth: Ink = { ramp: [w.skin[0], w.skin[1]], tone: 0, z: 0.16, unlit: true };
  if (pose.mouthOpen) {
    p.rect(31, y + 5, 4, 2, mouth);
    p.rect(32, y + 5, 2, 1, { ramp: [LINEN[4]], tone: 0, z: 0.15, unlit: true });
  } else {
    p.rect(31, y + 5, 3, 1, { ...mouth, tone: 1 });
  }
  if (w.glasses) {
    const rim: Ink = { ramp: [w.coat[1]], tone: 0, z: 0.15, unlit: true };
    for (const x of [28, 34]) {
      p.rect(x, y + 3, 4, 1, rim);
      p.rect(x, y, 1, 4, rim);
      p.rect(x + 4, y, 1, 4, rim);
      p.put(x + 3, y + 1, { ramp: [LINEN[4]], tone: 0, z: 0.14, unlit: true });
    }
    p.rect(32, y + 1, 2, 1, rim);
  }

  // 머리카락: 위에서 볕을 받는 덩어리와 앞머리.
  const strand = (x: number, py: number, o: { tone: number }) => {
    if ((x + py) % 6 === 0) o.tone = 0.09;
    if ((x + py) % 6 === 3) o.tone = -0.08;
  };
  p.ball(32.5, y - 5, 8, 5, hair, strand);
  switch (w.hairStyle) {
    case "swept":
      p.poly(
        [at(24, y - 6), at(33, y - 11), at(41, y - 8), at(40, y - 3), at(30, y - 3), at(25, y - 1)],
        hair,
        strand,
      );
      p.rect(39, y - 4, 2, 5, { ...hair, tone: 0.06 });
      break;
    case "crop":
      p.rect(25, y - 5, 2, 5, { ...hair, tone: 0.14 });
      p.rect(39, y - 5, 2, 5, { ...hair, tone: 0.06 });
      break;
    case "tousled":
      for (const [x, top, r] of [
        [27, -8, 3.4],
        [32, -10, 3.8],
        [37, -8, 3.6],
        [27, -4, 2.4],
        [33, -4, 2.2],
      ]) {
        p.ball(x, y + top, r, r * 0.9, hair, strand);
      }
      break;
    default:
      p.poly(
        [at(24, y - 4), at(35, y - 7), at(30, y - 1), at(26, y), at(25, y + 7), at(23, y + 7)],
        hair,
        strand,
      );
      p.poly(
        [at(34, y - 7), at(41, y - 4), at(42, y + 7), at(40, y + 7), at(39, y), at(36, y - 2)],
        { ...hair, tone: 0.12 },
        strand,
      );
  }
}
