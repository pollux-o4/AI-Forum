// 연사 한 명의 몸. 덩어리마다 방향을 적어 무대와 같은 조명으로 칠한다(약 52px 키).
import type { VenueTheme } from "../../protocol/forum";
import type { Ink, Plate, Vec } from "../raster/plate";
import { makeRamp, type RGB } from "../raster/surface";

export type CharacterVariantId = "keynote" | "moderator" | "founder" | "cto" | "guest";

/** 스프라이트에 보이는 차이를 만드는 값 전부. 이 값이 곧 캐시 키다. */
export interface ActorPose {
  variant: CharacterVariantId;
  venue: VenueTheme;
  seated: boolean;
  /** 걷는 중이면 0..3, 서 있으면 null. */
  stride: number | null;
  speaking: boolean;
  rebutting: boolean;
  mouthOpen: boolean;
  blink: boolean;
  gesture: 0 | 1;
}

interface Wardrobe {
  skin: readonly RGB[];
  hair: readonly RGB[];
  coat: readonly RGB[];
  shirt: readonly RGB[];
  pants: readonly RGB[];
  accent: readonly RGB[];
  hairStyle: "swept" | "bob" | "tousled" | "crop" | "long";
  neck: "tie" | "scarf" | "open";
  glasses?: boolean;
  beard?: boolean;
  /** 손에 든 화면. */
  slate?: boolean;
}

const FAIR = makeRamp(["#4a2430", "#7c4138", "#b36c50", "#dc9a72", "#f3c49a", "#ffe6c4"]);
const TAN = makeRamp(["#3c1e28", "#683630", "#9a5a42", "#c6845c", "#e8b184", "#fbdab0"]);
const DEEP = makeRamp(["#26141e", "#442428", "#6c3e34", "#985e44", "#c08860", "#e4b688"]);
const LINEN = makeRamp(["#4b4358", "#7c7280", "#aea29f", "#d8cbb8", "#f3e8d0", "#fffaea"]);
const SHOE = makeRamp(["#0b0810", "#171019", "#2a1d26", "#46333a", "#6e5550"]);
const SCREEN = makeRamp(["#17505e", "#3fa6ae", "#a4ecdf"]);

const WARDROBES: Record<CharacterVariantId, Wardrobe> = {
  keynote: {
    skin: FAIR,
    hair: makeRamp(["#1a1218", "#33222a", "#553a38", "#7f5c4a", "#ae8762", "#dab988"]),
    coat: makeRamp(["#100d1c", "#1f1b33", "#332e50", "#4e4870", "#766f93", "#aaa3b8"]),
    shirt: LINEN,
    pants: makeRamp(["#0e0c19", "#1a182c", "#2b2843", "#423e5e", "#625e7e"]),
    accent: makeRamp(["#5a2014", "#96401c", "#cf7428", "#f2ae48", "#ffe08e"]),
    hairStyle: "swept",
    neck: "tie",
    beard: true,
  },
  moderator: {
    skin: TAN,
    hair: makeRamp(["#1c0e14", "#38191c", "#5e2c24", "#8c4a32", "#bb7448", "#e2a870"]),
    coat: makeRamp(["#07201f", "#0f3a35", "#1c5a4c", "#358263", "#66ad7c", "#aed8a0"]),
    shirt: LINEN,
    pants: makeRamp(["#101421", "#1c2434", "#2e394c", "#475568", "#6b7a88"]),
    accent: makeRamp(["#0f4a40", "#208068", "#59b98c", "#b4ecc0"]),
    hairStyle: "bob",
    neck: "open",
    slate: true,
  },
  founder: {
    skin: FAIR,
    hair: makeRamp(["#2a1410", "#50271a", "#824526", "#b36a34", "#dc9a4e", "#f8cc82"]),
    coat: makeRamp(["#0c2036", "#143a58", "#22597e", "#3b82a4", "#70b0c4", "#b4dcdc"]),
    shirt: LINEN,
    pants: makeRamp(["#12121e", "#212434", "#363b4e", "#525a6c", "#7a8490"]),
    accent: makeRamp(["#214a70", "#4888b0", "#8cc8dc", "#e0f8f4"]),
    hairStyle: "tousled",
    neck: "open",
    glasses: true,
  },
  cto: {
    skin: DEEP,
    hair: makeRamp(["#08080f", "#13121d", "#231f2e", "#3a3344", "#5c5262"]),
    coat: makeRamp(["#2b1a18", "#4e3026", "#7a4e36", "#a8744a", "#d0a06a", "#f0cc98"]),
    shirt: LINEN,
    pants: makeRamp(["#14121c", "#242130", "#3a3546", "#575060", "#7e7580"]),
    accent: makeRamp(["#12384a", "#246880", "#58a4b0", "#b4e0d8"]),
    hairStyle: "crop",
    neck: "tie",
    slate: true,
  },
  guest: {
    skin: FAIR,
    hair: makeRamp(["#150b22", "#2a163e", "#46265e", "#6c4082", "#9a66a4", "#cc9cc4"]),
    coat: makeRamp(["#2a0a1c", "#4e122c", "#7e2040", "#b03a50", "#d86a68", "#f4a890"]),
    shirt: makeRamp(["#140f1e", "#241c32", "#3b304a", "#5a4c66"]),
    pants: makeRamp(["#100c1a", "#1e182c", "#332a42", "#4e425c", "#70627a"]),
    accent: makeRamp(["#6a3a12", "#a8681e", "#e0a03c", "#ffd880"]),
    hairStyle: "long",
    neck: "scarf",
  },
};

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

function drawHead(p: Plate, w: Wardrobe, y: number, pose: ActorPose): void {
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
