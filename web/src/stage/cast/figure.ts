// 연사 한 명의 몸. 덩어리마다 방향을 적어 무대와 같은 조명으로 칠한다(약 52px 키).
import type { Ink, Plate, Vec } from "../raster/plate";
import { drawHead } from "./head";
import type { ActorPose } from "./pose";
import { SCREEN, SHOE, WARDROBES, type Wardrobe } from "./wardrobe";

export const FIGURE = { w: 64, h: 72, footX: 32, footY: 66 } as const;

const at = (x: number, y: number): Vec => ({ x, y });

function drawLegs(p: Plate, w: Wardrobe, hipY: number, stride: number | null): void {
  const swing = stride === null ? 0 : [4, 0, -4, 0][stride];
  const lift = stride === null ? 0 : stride % 2;
  const foot = FIGURE.footY - 2;
  for (const side of [1, -1]) {
    const step = side * swing;
    const x = 32 + side * 3.2 + step;
    const y =
      foot - (side * swing < 0 || lift ? Math.abs(swing) * 0.3 + (side < 0 ? lift * 2 : 0) : 0);
    const cloth: Ink = { ramp: w.pants, tone: side < 0 ? 0.2 : 0.12, z: side < 0 ? 0.3 : 0.32 };
    const knee = at(32 + side * 3.2 + step * 0.7, (hipY + y) / 2);
    p.tube(at(32 + side * 2.6, hipY), knee, 3.2, 2.7, cloth);
    p.tube(knee, at(x, y - 1), 2.7, 2.1, cloth);
    p.ball(x + 0.6, y + 0.8, 3.6, 1.9, { ramp: SHOE, tone: 0.3, z: 0.29 });
  }
}

function drawTorso(p: Plate, w: Wardrobe, neckY: number, hipY: number): void {
  const coat: Ink = { ramp: w.coat, tone: 0.2, z: 0.28 };
  const outline = [
    at(28, neckY),
    at(36, neckY),
    at(41, neckY + 3),
    at(41.5, neckY + 9),
    at(39, hipY - 5),
    at(40.5, hipY + 4),
    at(23.5, hipY + 4),
    at(25, hipY - 5),
    at(22.5, neckY + 9),
    at(23, neckY + 3),
  ];
  p.poly(outline, coat, (x, y, o) => {
    o.nx = Math.max(-0.85, Math.min(0.85, (x - 32) / 10.5));
    o.ny = y < neckY + 4 ? -0.5 : 0.05;
    // 허리 주름과 앞섶.
    if (y > hipY - 6 && y < hipY - 3 && x % 5 === 1) o.tone = -0.1;
    if (x === 32 && y > neckY + 9) o.tone = -0.2;
  });
  p.poly([at(28.5, neckY - 1), at(36.5, neckY - 1), at(32.5, neckY + 11)], {
    ramp: w.shirt,
    tone: 0.4,
    z: 0.27,
  });
  for (const side of [-1, 1]) {
    const x = side < 0 ? 28 : 36;
    p.line(at(x, neckY), at(32 + (side > 0 ? 1 : 0), neckY + 11), {
      ...coat,
      tone: side < 0 ? 0.42 : 0.3,
      z: 0.26,
    });
    p.line(at(x + side, neckY + 1), at(32 + side, neckY + 10), {
      ...coat,
      tone: side < 0 ? 0.3 : 0.16,
      z: 0.26,
    });
  }
  if (w.neck === "tie") {
    p.rect(32, neckY + 1, 1, 8, { ramp: w.accent, tone: 0.4, z: 0.25 });
    p.rect(31, neckY + 5, 3, 3, { ramp: w.accent, tone: 0.34, z: 0.25 });
  }
  if (w.neck === "scarf") {
    const scarf: Ink = { ramp: w.accent, tone: 0.26, z: 0.24 };
    p.ball(32, neckY + 1, 7, 3, scarf);
    p.tube(at(35, neckY + 3), at(36, neckY + 13), 1.7, 1.9, { ...scarf, tone: 0.2 }, (_x, y, o) => {
      if (y > neckY + 11) o.tone = y % 2 ? 0.2 : -0.1;
    });
  }
}

/** 어깨에서 팔꿈치를 지나 손까지. */
function drawArm(p: Plate, w: Wardrobe, shoulder: Vec, elbow: Vec, hand: Vec, near: boolean): void {
  const sleeve: Ink = { ramp: w.coat, tone: near ? 0.26 : 0.14, z: near ? 0.22 : 0.3 };
  p.tube(shoulder, elbow, 3, 2.5, sleeve);
  p.tube(elbow, hand, 2.5, 1.9, sleeve);
  const len = Math.hypot(hand.x - elbow.x, hand.y - elbow.y) || 1;
  const tip = at(
    hand.x + ((hand.x - elbow.x) / len) * 2.2,
    hand.y + ((hand.y - elbow.y) / len) * 2.2,
  );
  p.ball(tip.x, tip.y, 2, 2, { ramp: w.skin, tone: 0.3, z: sleeve.z - 0.01 });
}

function drawSlate(p: Plate, y: number): void {
  p.poly([at(26, y), at(35, y - 1), at(36, y + 11), at(27, y + 12)], {
    ramp: SHOE,
    tone: 0.4,
    z: 0.21,
  });
  p.poly(
    [at(27, y + 1), at(34, y), at(35, y + 10), at(28, y + 11)],
    { ramp: SCREEN, tone: 0.62, z: 0.2, unlit: true },
    (_x, py, o) => {
      o.tone = (py - y) % 3 === 1 ? 0.3 : 0;
    },
  );
}

export function drawFigure(p: Plate, pose: ActorPose): void {
  const w = WARDROBES[pose.variant];
  const neckY = pose.seated ? 29 : 28;
  const hipY = pose.seated ? 52 : 48;
  const bob = pose.stride === null ? 0 : pose.stride % 2;
  const beat = pose.speaking || pose.rebutting ? (pose.gesture ? 2 : -1) : 0;
  const near = at(24, neckY + 5 - bob);
  const far = at(40, neckY + 5 - bob);
  const y = neckY - bob;

  if (!pose.seated) drawLegs(p, w, hipY, pose.stride);
  if (pose.rebutting) {
    // 상대를 가리킨다.
    drawArm(p, w, far, at(44, y + 13), at(40, y + 17), false);
    drawTorso(p, w, y, hipY - bob);
    drawHead(p, w, y - 9, pose);
    drawArm(p, w, near, at(17, y + 7), at(9, y + 3 + beat), true);
    return;
  }
  if (pose.speaking) {
    drawArm(p, w, far, at(47, y + 9), at(51, y + 1 - beat), false);
    drawTorso(p, w, y, hipY - bob);
    drawHead(p, w, y - 9, pose);
    drawArm(p, w, near, at(18, y + 11), at(13, y + 5 + beat), true);
    return;
  }
  const swing = pose.stride === null ? 0 : [3, 0, -3, 0][pose.stride];
  if (w.slate) {
    drawArm(p, w, far, at(43, y + 13), at(37, y + 15), false);
    drawTorso(p, w, y, hipY - bob);
    drawSlate(p, y + 8);
    drawArm(p, w, near, at(21, y + 13), at(25, y + 16), true);
  } else if (pose.seated) {
    drawTorso(p, w, y, hipY);
    drawArm(p, w, far, at(43, y + 14), at(36, y + 18), true);
    drawArm(p, w, near, at(21, y + 14), at(27, y + 18), true);
  } else {
    drawArm(p, w, far, at(43, y + 12), at(42 + swing, y + 20), false);
    drawTorso(p, w, y, hipY - bob);
    drawArm(p, w, near, at(21, y + 12), at(22 - swing, y + 20), true);
  }
  drawHead(p, w, y - 9, pose);
}
