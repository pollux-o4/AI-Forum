// 약 52px 키의 Hi-Bit 배우와 객석 실루엣. 자세별로 한 번만 굽는다.

import type { CharacterActionState, VenueTheme } from "../../protocol/forum";
import { clamp, makeRamp, PixelSurface, type RGB, sampleRamp } from "../raster/surface";

export type CharacterVariantId = "keynote" | "moderator" | "founder" | "cto" | "guest";

interface HairStyleConfig {
  skin: readonly RGB[];
  hair: readonly RGB[];
  eyeCol: RGB;
  hairStyle: "slick" | "bob" | "spiky" | "wavy";
  smile: boolean;
  brow?: "intense";
  glasses?: boolean;
  glassesCol?: RGB;
  headset?: boolean;
  headsetCol?: RGB;
  coat: readonly RGB[];
  shirt: readonly RGB[];
  accent: readonly RGB[];
  pants: readonly RGB[];
  tie?: boolean;
  scarf?: boolean;
  pose: "keynote" | "tablet" | "lean_in" | "slate" | "rebuttal";
  seated: boolean;
  seed: number;
}

interface RimSpec {
  c: RGB;
  a: number;
}

/** 몸체와, 번짐 효과에만 쓰는 발광 마스크. */
export interface Sprite {
  body: HTMLCanvasElement;
  glow: HTMLCanvasElement;
}

/** 스프라이트에 보이는 차이를 만드는 값 전부. 이 값이 곧 캐시 키다. */
interface ActorPose {
  variant: CharacterVariantId;
  venue: VenueTheme;
  seated: boolean;
  /** 걷는 중이면 0 또는 1, 서 있으면 null. */
  stride: 0 | 1 | null;
  speaking: boolean;
  rebutting: boolean;
  mouthOpen: boolean;
  blink: boolean;
  gesture: 0 | 1;
}

const SKIN_LIGHT = makeRamp(["#6e3a35", "#ad6a50", "#d99c77", "#f5ccb0", "#ffead8"]);
const SKIN_WARM = makeRamp(["#5f312c", "#985a44", "#c78762", "#ebb994", "#ffe0c8"]);
const SKIN_DEEP = makeRamp(["#3e2020", "#69382f", "#965842", "#c2805e", "#e4aa84"]);
const OUT_DARK: RGB = [12, 10, 22];

const spriteCache = new Map<string, Sprite>();

function applyOutlineAndRim(
  sprite: PixelSurface,
  rimLeft: RimSpec,
  rimRight: RimSpec,
  rimTop: RimSpec,
  outlineCol: RGB = OUT_DARK,
): PixelSurface {
  const w = sprite.w;
  const h = sprite.h;
  const out = new PixelSurface(w, h);
  out.data.set(sprite.data);

  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const c = sprite.getPx(x, y);
      if (c[3] > 0) {
        const leftEmpty = sprite.getPx(x - 1, y)[3] === 0;
        const rightEmpty = sprite.getPx(x + 1, y)[3] === 0;
        const topEmpty = sprite.getPx(x, y - 1)[3] === 0;
        let r = c[0];
        let g = c[1];
        let b = c[2];
        if (leftEmpty) {
          r = r * (1 - rimLeft.a) + rimLeft.c[0] * rimLeft.a;
          g = g * (1 - rimLeft.a) + rimLeft.c[1] * rimLeft.a;
          b = b * (1 - rimLeft.a) + rimLeft.c[2] * rimLeft.a;
        }
        if (rightEmpty) {
          r = r * (1 - rimRight.a) + rimRight.c[0] * rimRight.a;
          g = g * (1 - rimRight.a) + rimRight.c[1] * rimRight.a;
          b = b * (1 - rimRight.a) + rimRight.c[2] * rimRight.a;
        }
        if (topEmpty) {
          r = r * (1 - rimTop.a) + rimTop.c[0] * rimTop.a;
          g = g * (1 - rimTop.a) + rimTop.c[1] * rimTop.a;
          b = b * (1 - rimTop.a) + rimTop.c[2] * rimTop.a;
        }
        out.setPx(
          x,
          y,
          [
            clamp(Math.round(r), 0, 255),
            clamp(Math.round(g), 0, 255),
            clamp(Math.round(b), 0, 255),
          ],
          255,
        );
        continue;
      }
      if (
        sprite.getPx(x - 1, y)[3] > 180 ||
        sprite.getPx(x + 1, y)[3] > 180 ||
        sprite.getPx(x, y - 1)[3] > 180 ||
        sprite.getPx(x, y + 1)[3] > 180
      ) {
        out.setPx(x, y, outlineCol, 248);
      }
    }
  }
  return out;
}

function drawArmSeg(
  s: PixelSurface,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thick: number,
  col: RGB,
  hiCol: RGB | null,
): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  const r = Math.floor(thick / 2);
  for (let i = 0; i <= steps; i += 1) {
    const f = i / steps;
    const px = Math.round(x0 + (x1 - x0) * f);
    const py = Math.round(y0 + (y1 - y0) * f);
    s.fillRect(px - r, py - r, thick, thick, col);
    if (hiCol) s.setPx(px - r, py - r, hiCol);
  }
}

function drawDetailedHead(
  s: PixelSurface,
  cx: number,
  cy: number,
  cfg: HairStyleConfig,
  speakingOpen: boolean,
  blink: boolean,
): void {
  const skin = cfg.skin;
  const hair = cfg.hair;
  const hairSpec = sampleRamp(hair, 0.94);
  const hairHi = sampleRamp(hair, 0.74);
  const hairMid = sampleRamp(hair, 0.5);
  const hairDark = sampleRamp(hair, 0.2);

  if (cfg.hairStyle === "bob" || cfg.hairStyle === "wavy") {
    const len = cfg.hairStyle === "wavy" ? 13 : 9;
    s.fillEllipse(cx, cy + 1, 7.6, 8.2, hairDark);
    s.fillRect(cx - 8, cy + 1, 17, len, hairDark);
    s.fillRect(cx - 7, cy + 1, 15, len - 2, hairMid);
    s.fillRect(cx - 6, cy + 2, 2, len - 3, hairDark);
    s.fillRect(cx + 5, cy + 2, 2, len - 3, hairDark);
    s.fillRect(cx - 8, cy + len - 2, 3, 2, hairDark);
    s.fillRect(cx + 6, cy + len - 2, 3, 2, hairDark);
  }

  s.fillRect(cx - 2, cy + 5, 5, 6, sampleRamp(skin, 0.48));
  s.fillRect(cx - 2, cy + 5, 5, 2, sampleRamp(skin, 0.2));

  s.fillRect(cx - 5, cy - 4, 11, 6, sampleRamp(skin, 0.65));
  s.fillRect(cx - 6, cy - 2, 13, 4, sampleRamp(skin, 0.62));
  s.fillRect(cx - 5, cy + 2, 11, 2, sampleRamp(skin, 0.56));
  s.fillRect(cx - 4, cy + 4, 9, 1, sampleRamp(skin, 0.44));
  s.fillRect(cx - 2, cy + 5, 5, 1, sampleRamp(skin, 0.34));
  s.fillRect(cx - 4, cy - 3, 7, 3, sampleRamp(skin, 0.88));
  s.fillRect(cx - 5, cy, 3, 2, sampleRamp(skin, 0.78));
  s.fillRect(cx + 3, cy - 2, 2, 5, sampleRamp(skin, 0.42));
  s.setPx(cx - 4, cy + 2, [224, 118, 118], 130);
  s.setPx(cx + 4, cy + 2, [200, 102, 102], 95);
  s.fillRect(cx - 7, cy - 1, 2, 3, sampleRamp(skin, 0.52));
  s.fillRect(cx + 6, cy - 1, 2, 3, sampleRamp(skin, 0.36));
  s.setPx(cx, cy + 2, sampleRamp(skin, 0.32));

  const eyeY = cy - 1;
  if (blink) {
    s.fillRect(cx - 4, eyeY + 1, 3, 1, hairDark);
    s.fillRect(cx + 2, eyeY + 1, 3, 1, hairDark);
  } else {
    s.fillRect(cx - 4, eyeY - 1, 3, 1, hairDark);
    s.fillRect(cx - 4, eyeY, 3, 2, [245, 247, 252]);
    s.fillRect(cx - 3, eyeY, 2, 2, cfg.eyeCol);
    s.setPx(cx - 3, eyeY, [255, 255, 255]);
    s.setPx(cx - 2, eyeY + 1, [20, 24, 42]);

    s.fillRect(cx + 2, eyeY - 1, 3, 1, hairDark);
    s.fillRect(cx + 2, eyeY, 3, 2, [245, 247, 252]);
    s.fillRect(cx + 2, eyeY, 2, 2, cfg.eyeCol);
    s.setPx(cx + 2, eyeY, [255, 255, 255]);
    s.setPx(cx + 3, eyeY + 1, [20, 24, 42]);
  }

  if (cfg.brow === "intense") {
    s.fillRect(cx - 4, eyeY - 3, 2, 1, hairDark);
    s.setPx(cx - 2, eyeY - 2, hairDark);
    s.setPx(cx + 2, eyeY - 2, hairDark);
    s.fillRect(cx + 3, eyeY - 3, 2, 1, hairDark);
  } else {
    s.fillRect(cx - 4, eyeY - 3, 3, 1, hairDark);
    s.fillRect(cx + 2, eyeY - 3, 3, 1, hairDark);
  }

  if (speakingOpen) {
    s.fillRect(cx - 1, cy + 3, 3, 2, [126, 40, 48]);
    s.fillRect(cx - 1, cy + 3, 3, 1, [246, 232, 224]);
  } else if (cfg.smile) {
    s.fillRect(cx - 1, cy + 3, 3, 1, [145, 62, 62]);
    s.setPx(cx + 2, cy + 2, [145, 62, 62]);
  } else {
    s.fillRect(cx - 1, cy + 3, 3, 1, [122, 58, 56]);
  }

  if (cfg.glasses) {
    const fr = cfg.glassesCol ?? [224, 242, 254];
    s.strokeRect(cx - 5, eyeY - 1, 4, 4, fr, 240);
    s.strokeRect(cx + 1, eyeY - 1, 4, 4, fr, 240);
    s.setPx(cx - 1, eyeY, fr);
    s.setPx(cx, eyeY, fr);
    s.setPx(cx - 4, eyeY, [255, 255, 255], 150);
    s.setPx(cx + 2, eyeY, [255, 255, 255], 150);
  }

  s.fillEllipse(cx, cy - 6, 7.6, 4.4, hairMid);
  s.fillRect(cx - 7, cy - 5, 15, 2, hairMid);
  s.fillRect(cx - 5, cy - 8, 9, 1, hairHi);
  s.fillRect(cx - 4, cy - 7, 4, 1, hairSpec);
  s.fillRect(cx + 1, cy - 7, 3, 1, hairSpec);

  if (cfg.hairStyle === "spiky") {
    s.fillRect(cx - 7, cy - 9, 3, 3, hairMid);
    s.fillRect(cx - 3, cy - 11, 4, 4, hairHi);
    s.setPx(cx - 2, cy - 11, hairSpec);
    s.fillRect(cx + 2, cy - 10, 4, 4, hairMid);
    s.fillRect(cx - 7, cy - 4, 2, 5, hairDark);
    s.fillRect(cx + 6, cy - 4, 2, 5, hairDark);
    s.fillRect(cx - 4, cy - 4, 2, 2, hairMid);
    s.fillRect(cx + 1, cy - 4, 2, 2, hairDark);
  } else if (cfg.hairStyle === "slick") {
    s.fillRect(cx - 7, cy - 8, 14, 3, hairMid);
    s.fillRect(cx - 5, cy - 9, 9, 1, hairSpec);
    s.fillRect(cx - 7, cy - 5, 2, 6, hairDark);
    s.fillRect(cx + 6, cy - 5, 2, 6, hairDark);
    s.fillRect(cx - 5, cy - 5, 4, 1, hairDark);
    s.fillRect(cx + 2, cy - 5, 3, 2, hairHi);
  } else {
    s.fillRect(cx - 8, cy - 4, 2, 9, hairMid);
    s.fillRect(cx + 7, cy - 4, 2, 9, hairDark);
    s.fillRect(cx - 5, cy - 4, 4, 2, hairHi);
    s.fillRect(cx - 1, cy - 4, 2, 1, hairMid);
    s.fillRect(cx + 1, cy - 4, 4, 2, hairDark);
  }

  if (cfg.headset) {
    const hc = cfg.headsetCol ?? [52, 211, 153];
    s.fillRect(cx + 6, cy - 3, 2, 5, [30, 41, 59]);
    s.fillRect(cx + 6, cy - 2, 2, 2, hc);
    s.drawLine(cx + 6, cy + 2, cx + 2, cy + 4, [148, 163, 184]);
    s.setPx(cx + 1, cy + 4, hc);
  }
}

function drawTorsoAndCoat(
  s: PixelSurface,
  cx: number,
  ty: number,
  cfg: HairStyleConfig,
  stride: 0 | 1 | null,
): void {
  const seated = cfg.seated;
  const darkC = sampleRamp(cfg.coat, 0.18);
  const midC = sampleRamp(cfg.coat, 0.54);
  const hiC = sampleRamp(cfg.coat, 0.84);
  const torsoH = seated ? 18 : 21;

  s.fillRect(cx - 6, ty, 13, 2, hiC);
  s.fillRect(cx - 8, ty + 1, 17, 3, midC);
  s.fillRect(cx - 9, ty + 3, 19, 6, midC);
  s.fillRect(cx - 8, ty + 9, 17, 5, midC);
  s.fillRect(cx - 7, ty + 14, 15, torsoH - 14, midC);
  s.fillRect(cx - 8, ty + 2, 2, 10, hiC);
  s.fillRect(cx - 7, ty + 12, 2, torsoH - 12, hiC);
  s.fillRect(cx + 6, ty + 2, 3, 11, darkC);
  s.fillRect(cx + 5, ty + 13, 2, torsoH - 13, darkC);
  s.fillRect(cx - 4, ty + 8, 1, torsoH - 9, darkC);
  s.fillRect(cx + 3, ty + 8, 1, torsoH - 9, darkC);

  s.fillRect(cx - 3, ty, 7, 10, sampleRamp(cfg.shirt, 0.72));
  s.fillRect(cx - 2, ty + 1, 5, 8, sampleRamp(cfg.shirt, 0.94));
  s.drawLine(cx - 4, ty, cx - 1, ty + 9, darkC);
  s.drawLine(cx + 4, ty, cx + 1, ty + 9, darkC);
  s.fillRect(cx - 5, ty + 1, 2, 5, hiC);
  s.fillRect(cx + 4, ty + 1, 2, 5, midC);

  if (!seated) {
    s.fillRect(cx - 7, ty + 15, 15, 2, [22, 18, 28]);
    s.fillRect(cx - 1, ty + 15, 3, 2, sampleRamp(cfg.accent, 0.9));
  }

  if (cfg.scarf) {
    s.fillRect(cx - 7, ty - 1, 15, 4, sampleRamp(cfg.accent, 0.65));
    s.fillRect(cx - 6, ty - 1, 13, 1, sampleRamp(cfg.accent, 0.94));
    s.fillRect(cx - 6, ty + 2, 13, 1, sampleRamp(cfg.accent, 0.25));
    s.fillRect(cx + 2, ty + 3, 4, 10, sampleRamp(cfg.accent, 0.56));
    s.fillRect(cx + 3, ty + 3, 2, 9, sampleRamp(cfg.accent, 0.86));
    s.setPx(cx + 2, ty + 12, sampleRamp(cfg.accent, 0.24));
    s.setPx(cx + 5, ty + 12, sampleRamp(cfg.accent, 0.24));
  } else if (cfg.tie) {
    s.fillRect(cx, ty + 1, 1, 9, sampleRamp(cfg.accent, 0.88));
    s.fillRect(cx - 1, ty + 8, 3, 3, sampleRamp(cfg.accent, 0.68));
    s.setPx(cx, ty + 9, sampleRamp(cfg.accent, 0.98));
  } else {
    s.fillRect(cx - 2, ty + 1, 1, 6, sampleRamp(cfg.accent, 0.9));
    s.fillRect(cx + 2, ty + 1, 1, 6, sampleRamp(cfg.accent, 0.72));
  }

  if (!seated) {
    const legY = ty + 19;
    s.fillRect(cx - 8, legY - 2, 4, 5, darkC);
    s.fillRect(cx + 5, legY - 2, 4, 5, darkC);
    const { pants } = cfg;
    const liftLeft = stride === 0 ? 3 : 0;
    const liftRight = stride === 1 ? 3 : 0;
    s.fillRect(cx - 6, legY + 1, 5, 13 - liftLeft, sampleRamp(pants, 0.56));
    s.fillRect(cx - 6, legY + 1, 2, 13 - liftLeft, sampleRamp(pants, 0.78));
    s.fillRect(cx + 1, legY + 1, 5, 13 - liftRight, sampleRamp(pants, 0.4));
    s.fillRect(cx + 4, legY + 1, 2, 13 - liftRight, sampleRamp(pants, 0.22));
    s.fillRect(cx - 7, legY + 13 - liftLeft, 6, 3, [22, 18, 30]);
    s.fillRect(cx - 6, legY + 13 - liftLeft, 4, 1, [82, 72, 98]);
    s.fillRect(cx + 1, legY + 13 - liftRight, 6, 3, [22, 18, 30]);
    s.fillRect(cx + 2, legY + 13 - liftRight, 4, 1, [68, 60, 84]);
  }
}

function getCharacterConfig(variant: CharacterVariantId, venue: VenueTheme): HairStyleConfig {
  const isCyber = venue === "cyber_neon";
  const isStudio = venue === "twilight_studio";

  switch (variant) {
    case "keynote":
      return {
        skin: SKIN_LIGHT,
        hair: makeRamp(["#1f1716", "#3d2d25", "#614738", "#916f59"]),
        eyeCol: [38, 62, 112],
        hairStyle: "slick",
        smile: true,
        seed: 1,
        coat: isCyber
          ? makeRamp(["#0f101d", "#21233a", "#383d5e", "#6e6187"])
          : isStudio
            ? makeRamp(["#592e0d", "#9e5312", "#d98221", "#f9c452"])
            : makeRamp(["#15121d", "#2a2333", "#41374f", "#6d607c"]),
        shirt: makeRamp(["#9ca3af", "#cbd5e1", "#e2e8f0", "#f8fafc"]),
        accent: makeRamp(["#92400e", "#d97706", "#f59e0b", "#fde68a"]),
        pants: makeRamp(["#0d0f1a", "#1b2033", "#2b334e", "#455070"]),
        tie: true,
        pose: "keynote",
        seated: false,
      };
    case "moderator":
      return {
        skin: SKIN_WARM,
        hair: makeRamp(["#211310", "#4a291d", "#7c4a35", "#b57c5e"]),
        eyeCol: [24, 74, 64],
        hairStyle: "bob",
        smile: true,
        seed: 2,
        headset: true,
        headsetCol: isCyber ? [16, 255, 192] : [52, 211, 153],
        coat: isCyber
          ? makeRamp(["#0b1d24", "#153642", "#205563", "#388594"])
          : makeRamp(["#063a2b", "#0b6148", "#12916c", "#34d399"]),
        shirt: makeRamp(["#94a3b8", "#cbd5e1", "#e2e8f0", "#f8fafc"]),
        accent: makeRamp(["#065f46", "#10b981", "#6ee7b7", "#d1fae5"]),
        pants: makeRamp(["#0f172a", "#1e293b", "#334155", "#475569"]),
        pose: "tablet",
        seated: false,
      };
    case "founder":
      return {
        skin: SKIN_LIGHT,
        hair: makeRamp(["#2b1a12", "#593522", "#8b583a", "#c48a62"]),
        eyeCol: [28, 92, 142],
        hairStyle: "spiky",
        glasses: true,
        glassesCol: isCyber ? [0, 229, 255] : [224, 242, 254],
        smile: true,
        seed: 3,
        coat: isStudio
          ? makeRamp(["#09345c", "#0f5c9e", "#2094f0", "#7dd3fc"])
          : makeRamp(["#0a3652", "#0d638e", "#1e9ad4", "#7dd3fc"]),
        shirt: makeRamp(["#a5b4fc", "#cbd5e1", "#f1f5f9", "#ffffff"]),
        accent: makeRamp(["#0284c7", "#38bdf8", "#bae6fd", "#f0f9ff"]),
        pants: makeRamp(["#111827", "#1f2937", "#374151", "#4b5563"]),
        pose: "lean_in",
        seated: true,
      };
    case "cto":
      return {
        skin: SKIN_DEEP,
        hair: makeRamp(["#0d0f1a", "#1b2033", "#2e3854", "#516085"]),
        eyeCol: [22, 46, 86],
        hairStyle: "slick",
        glasses: isStudio,
        smile: false,
        seed: 4,
        coat: isStudio
          ? makeRamp(["#453a31", "#78685a", "#b09e8c", "#e6d8c8"])
          : makeRamp(["#0d1c38", "#163363", "#245294", "#4d84cf"]),
        shirt: makeRamp(["#94a3b8", "#cbd5e1", "#e2e8f0", "#f8fafc"]),
        accent: makeRamp(["#0369a1", "#0ea5e9", "#7dd3fc", "#e0f2fe"]),
        pants: makeRamp(["#0f172a", "#1e293b", "#334155", "#475569"]),
        tie: true,
        pose: "slate",
        seated: true,
      };
    case "guest":
      return {
        skin: SKIN_LIGHT,
        hair: makeRamp(["#1c102e", "#381f57", "#5b378a", "#8e66bd"]),
        eyeCol: [130, 44, 142],
        hairStyle: "wavy",
        brow: "intense",
        smile: false,
        seed: 5,
        coat: isStudio
          ? makeRamp(["#48122b", "#851d4c", "#c9366a", "#fb7185"])
          : isCyber
            ? makeRamp(["#380c2c", "#701452", "#b5246f", "#ff4da6"])
            : makeRamp(["#1c162b", "#31274a", "#4a3d6d", "#72619c"]),
        shirt: makeRamp(["#1d1a2c", "#302d47", "#494466", "#706a94"]),
        accent: isCyber
          ? makeRamp(["#7f1d1d", "#dc2626", "#fb7185", "#ffe4e6"])
          : isStudio
            ? makeRamp(["#9a3412", "#f97316", "#fdba74", "#ffedd5"])
            : makeRamp(["#4c1d95", "#7c3aed", "#c084fc", "#f3e8ff"]),
        pants: makeRamp(["#141024", "#231c3d", "#352b59", "#4f4280"]),
        scarf: true,
        pose: "rebuttal",
        seated: true,
      };
  }
}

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
  const gesture = (beat & 1) as 0 | 1;
  const speaking = state === "speaking";
  return {
    variant,
    venue,
    seated,
    stride: walking ? ((Math.floor(t * 9) & 1) as 0 | 1) : null,
    speaking,
    rebutting: state === "rebuttal_ready",
    mouthOpen: speaking && gesture === 0,
    blink: beat === 3 && Math.floor(t * 0.5 + offset) % 7 === 0,
    gesture,
  };
}

export function getActorSprite(pose: ActorPose): Sprite {
  const { variant, venue, speaking: isSpeaking, rebutting: isRebuttal } = pose;
  const { mouthOpen: speakingOpen, blink, gesture: gestureStep } = pose;
  const key = `${variant}|${venue}|${pose.seated}|${pose.stride}|${isSpeaking}|${isRebuttal}|${speakingOpen}|${blink}|${gestureStep}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;

  const s = new PixelSurface(64, 76);
  const emissive = new PixelSurface(64, 76);
  const cx = 32;
  const cfg = { ...getCharacterConfig(variant, venue), seated: pose.seated };
  const headY = cfg.seated ? 25 : 18;
  const torsoY = headY + 11;

  drawTorsoAndCoat(s, cx, torsoY, cfg, pose.stride);

  const coatMid = sampleRamp(cfg.coat, 0.54);
  const coatHi = sampleRamp(cfg.coat, 0.84);
  const skinHi = sampleRamp(cfg.skin, 0.78);
  const wave = gestureStep === 0 ? -1 : 1;

  if (cfg.pose === "keynote") {
    drawArmSeg(s, cx - 8, torsoY + 3, cx - 13, torsoY + 7, 4, coatMid, coatHi);
    drawArmSeg(
      s,
      cx - 13,
      torsoY + 7,
      cx - 17,
      torsoY + 2 + (isSpeaking ? wave : 0),
      3,
      coatMid,
      coatHi,
    );
    s.fillRect(cx - 19, torsoY + (isSpeaking ? wave : 0), 3, 3, skinHi);
    drawArmSeg(s, cx + 8, torsoY + 3, cx + 13, torsoY + 6, 4, coatMid, coatHi);
    drawArmSeg(
      s,
      cx + 13,
      torsoY + 6,
      cx + 17,
      torsoY - 1 - (isSpeaking ? wave : 0),
      3,
      coatHi,
      coatHi,
    );
    s.fillRect(cx + 16, torsoY - 3 - (isSpeaking ? wave : 0), 3, 3, skinHi);
  } else if (cfg.pose === "tablet") {
    drawArmSeg(s, cx - 8, torsoY + 3, cx - 10, torsoY + 10, 4, coatMid, coatHi);
    drawArmSeg(s, cx + 8, torsoY + 3, cx + 10, torsoY + 10, 4, coatMid, coatHi);
    s.fillRect(cx - 6, torsoY + 7, 10, 11, [15, 23, 42]);
    const tabCol: RGB = venue === "cyber_neon" ? [0, 229, 255] : [186, 230, 253];
    s.fillRect(cx - 5, torsoY + 8, 8, 9, tabCol);
    emissive.fillRect(
      cx - 5,
      torsoY + 8,
      8,
      9,
      venue === "cyber_neon" ? [0, 229, 255] : [125, 211, 252],
      145,
    );
    s.fillRect(cx - 7, torsoY + 10, 2, 3, skinHi);
    s.fillRect(cx + 3, torsoY + 10, 2, 3, skinHi);
  } else if (cfg.pose === "lean_in") {
    drawArmSeg(s, cx - 8, torsoY + 3, cx - 11, torsoY + 10, 4, coatHi, coatHi);
    drawArmSeg(
      s,
      cx - 11,
      torsoY + 10,
      cx - 6,
      torsoY + 14 + (isSpeaking ? wave : 0),
      3,
      coatMid,
      coatHi,
    );
    drawArmSeg(s, cx + 8, torsoY + 3, cx + 11, torsoY + 10, 4, coatMid, coatHi);
    drawArmSeg(s, cx + 11, torsoY + 10, cx + 7, torsoY + 14, 3, coatMid, null);
    s.fillRect(cx - 6, torsoY + 13, 3, 2, skinHi);
    s.fillRect(cx + 5, torsoY + 13, 3, 2, skinHi);
  } else if (cfg.pose === "slate") {
    drawArmSeg(s, cx - 8, torsoY + 3, cx - 10, torsoY + 9, 4, coatMid, coatHi);
    drawArmSeg(s, cx + 8, torsoY + 3, cx + 10, torsoY + 9, 4, coatMid, coatHi);
    s.fillRect(cx - 5, torsoY + 6, 10, 9, [15, 23, 42]);
    s.fillRect(cx - 4, torsoY + 7, 8, 7, [56, 189, 248]);
    emissive.fillRect(cx - 4, torsoY + 7, 8, 7, [56, 189, 248], 130);
    s.fillRect(cx - 3, torsoY + 9, 4, 1, [224, 242, 254]);
    s.fillRect(cx - 3, torsoY + 11, 6, 1, [224, 242, 254]);
  } else {
    const pulse = isSpeaking || isRebuttal ? wave : 0;
    drawArmSeg(s, cx - 8, torsoY + 3, cx - 13, torsoY + 6, 4, coatHi, coatHi);
    drawArmSeg(s, cx - 13, torsoY + 6, cx - 19, torsoY + 2 + pulse, 3, coatHi, coatHi);
    s.fillRect(cx - 21, torsoY + pulse, 3, 3, skinHi);
    drawArmSeg(s, cx + 8, torsoY + 3, cx + 11, torsoY + 10, 4, coatMid, null);
    s.fillRect(cx + 9, torsoY + 10, 3, 3, skinHi);
  }

  drawDetailedHead(s, cx, headY, cfg, speakingOpen, blink);

  if (cfg.headset && cfg.headsetCol) {
    emissive.setPx(cx + 1, headY + 4, cfg.headsetCol, 220);
    emissive.fillRect(cx + 6, headY - 2, 2, 2, cfg.headsetCol, 190);
  }

  const boost = isSpeaking || isRebuttal ? 0.16 : 0;
  const rimConfig = isRebuttal
    ? {
        left: { c: [255, 72, 92] as RGB, a: 0.92 },
        right: { c: [255, 160, 80] as RGB, a: 0.72 },
        top: { c: [255, 210, 190] as RGB, a: 0.62 },
      }
    : venue === "cyber_neon"
      ? variant === "keynote"
        ? {
            left: { c: [255, 178, 78] as RGB, a: Math.min(1, 0.78 + boost) },
            right: { c: [255, 46, 147] as RGB, a: 0.7 },
            top: { c: [255, 225, 160] as RGB, a: 0.56 },
          }
        : variant === "guest"
          ? {
              left: { c: [255, 72, 92] as RGB, a: Math.min(1, 0.9 + boost) },
              right: { c: [168, 85, 247] as RGB, a: 0.6 },
              top: { c: [255, 185, 210] as RGB, a: 0.5 },
            }
          : {
              left: { c: [0, 229, 255] as RGB, a: Math.min(1, 0.78 + boost) },
              right: { c: [255, 46, 147] as RGB, a: 0.55 },
              top: { c: [185, 246, 255] as RGB, a: 0.48 },
            }
      : venue === "twilight_studio"
        ? {
            left: { c: [255, 226, 134] as RGB, a: Math.min(1, 0.62 + boost) },
            right: { c: [56, 224, 240] as RGB, a: 0.52 },
            top: { c: [255, 244, 196] as RGB, a: 0.46 },
          }
        : {
            left: { c: [255, 206, 104] as RGB, a: Math.min(1, 0.7 + boost) },
            right: { c: [110, 178, 255] as RGB, a: 0.4 },
            top: { c: [255, 230, 168] as RGB, a: 0.46 },
          };

  const outlined = applyOutlineAndRim(s, rimConfig.left, rimConfig.right, rimConfig.top, OUT_DARK);
  const result: Sprite = { body: outlined.commit(), glow: emissive.commit() };
  spriteCache.set(key, result);
  return result;
}

export interface AudiencePose {
  lift: number;
  /** 박수 치는 손의 높이. 박수를 치지 않으면 null. */
  hand: number | null;
}

export const AUDIENCE_ORIGIN = { x: 16, y: 14 } as const;
const IDLE: AudiencePose = { lift: 0, hand: null };

export function audiencePoseAt(clapping: boolean, variant: number, t: number): AudiencePose {
  if (!clapping) return IDLE;
  return {
    lift: Math.round(Math.abs(Math.sin(t * 7 + variant * 1.4)) * -2),
    hand: -1 - Math.round(Math.sin(t * 10 + variant) * 2),
  };
}

export function bakeAudienceSprite(
  look: { base: RGB; rim: RGB; seat: RGB; variant: number },
  pose: AudiencePose,
): Sprite {
  const { base, rim, seat, variant } = look;
  const surf = new PixelSurface(32, 42);
  const glow = new PixelSurface(32, 42);
  const cx = AUDIENCE_ORIGIN.x;
  const cy = AUDIENCE_ORIGIN.y;
  const y = cy + pose.lift;

  surf.fillRect(cx - 12, cy + 4, 24, 22, seat);
  surf.fillRect(cx - 11, cy + 2, 22, 3, seat);
  surf.fillRect(cx - 10, cy + 2, 20, 1, rim, 72);
  const arm: RGB = [Math.max(0, seat[0] - 8), Math.max(0, seat[1] - 6), Math.max(0, seat[2] - 8)];
  surf.fillRect(cx - 13, cy + 12, 2, 14, arm);
  surf.fillRect(cx + 11, cy + 12, 2, 14, arm);

  surf.fillEllipse(cx, y + 12, 9.6, 8, base);
  surf.fillRect(cx - 9, y + 11, 18, 15, base);
  for (let dx = -8; dx <= 8; dx += 1) {
    const top = Math.round(12 - Math.sqrt(Math.max(0, 1 - (dx / 9.6) ** 2)) * 8);
    surf.setPx(cx + dx, y + top, rim, 205);
  }

  const headR = 5 + (variant % 2) * 0.5;
  surf.fillEllipse(cx, y + 2, headR, headR + 0.5, base);
  if (variant % 3 === 1) surf.fillEllipse(cx, y - 4, 3, 2.2, base);
  if (variant % 3 === 2) surf.fillRect(cx - 6, y + 1, 12, 6, base);
  for (let dx = -4; dx <= 4; dx += 1) {
    const top = Math.round(2 - Math.sqrt(Math.max(0, 1 - (dx / headR) ** 2)) * (headR + 0.5));
    surf.setPx(cx + dx, y + top, rim, 225);
    glow.setPx(cx + dx, y + top, rim, 50);
  }

  if (pose.hand !== null) {
    for (const hx of [cx - 8, cx + 6]) surf.fillRect(hx, y + pose.hand, 3, 4, base);
    surf.setPx(cx - 7, y + pose.hand, rim, 195);
    surf.setPx(cx + 7, y + pose.hand, rim, 195);
  }
  return { body: surf.commit(), glow: glow.commit() };
}
