// 장소 전략의 계약. 장소별 차이는 값과 화가로만 표현하고, 그리는 순서는 VenueScene이 정한다.
import type { VenueTheme } from "../../protocol/forum";
import type { PixelBrush, PixelSurface, RGB } from "../raster/surface";

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GodRay {
  x0: number;
  y0: number;
  w0: number;
  x1: number;
  y1: number;
  w1: number;
  rgb: RGB;
  alpha: number;
}

/** 합성기가 읽는 조명·렌즈 수치. */
export interface VenueLook {
  dofTopRadius: number;
  dofTopAlpha: number;
  dofBottomRadius: number;
  dofBottomAlpha: number;
  reflectStrength: number;
  reflectRipple: number;
  bloomTightRadius: number;
  bloomTightAlpha: number;
  bloomWideRadius: number;
  bloomWideAlpha: number;
  /** 발언자를 따라가는 주 조명. */
  keyLight: Omit<GodRay, "x1" | "y1">;
  fillLights: readonly GodRay[];
  gradeTint: string;
  gradeBlend: GlobalCompositeOperation;
  vigColor: string;
  vigAlpha: number;
}

export interface ScreenStyle extends Rect {
  accent: string;
  frame: readonly RGB[];
  background: RGB;
  wave: readonly [RGB, RGB, RGB];
  mode: "classic" | "studio" | "cyber_clean";
}

export interface AudienceMember {
  x: number;
  y: number;
  base: RGB;
  rim: RGB;
  seat: RGB;
  variant: number;
  claps: "always" | "on_applause" | "never";
}

export type Painter = (body: PixelBrush, glow: PixelBrush) => void;
export type LivePainter = (body: PixelBrush, glow: PixelBrush, t: number) => void;

export interface Venue {
  id: VenueTheme;
  look: VenueLook;
  screen: ScreenStyle;
  audience: readonly AudienceMember[];
  /** 불투명 배경(L0)과 바닥(L1). 한 번만 굽는다. */
  bakeSet(backdrop: PixelSurface, floor: PixelSurface): void;
  /** 움직이지 않는 소품. 한 번만 굽는다. */
  bakeProps?: Painter;
  bakePodium: Painter;
  bakeDesk: Painter;
  /** 물결처럼 매 프레임 바뀌며 소품보다 먼저 깔리는 불투명 배경. */
  createBackdropMotion?: () => (ctx: CanvasRenderingContext2D, t: number) => void;
  liveProps?: LivePainter;
  liveForeground?: LivePainter;
  /** 비·먼지처럼 합성 뒤에 얹는 대기 효과. density는 0..1. */
  drawAir(ctx: CanvasRenderingContext2D, scale: number, t: number, density: number): void;
}

/** 0..1로 흐르는 값을 음수에서도 안전하게 감는다. */
export function wrap(value: number, period: number): number {
  return ((value % period) + period) % period;
}
