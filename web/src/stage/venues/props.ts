// 여러 장소가 함께 쓰는 소품과 전광판.
import { clamp, type PixelBrush, type RGB, sampleRamp } from "../raster/surface";
import type { ScreenStyle } from "./venue";

const FLAME_WHITE: RGB = [255, 252, 224];
const FLAME_GOLD: RGB = [255, 198, 72];
const FLAME_ORANGE: RGB = [235, 108, 32];

export function drawSconce(
  body: PixelBrush,
  glow: PixelBrush,
  cx: number,
  cy: number,
  brass: readonly RGB[],
): void {
  body.fillRect(cx - 2, cy - 2, 5, 11, sampleRamp(brass, 0.45));
  body.fillRect(cx - 1, cy - 1, 3, 9, sampleRamp(brass, 0.72));
  body.setPx(cx, cy, sampleRamp(brass, 0.95));
  body.fillRect(cx - 4, cy + 2, 9, 2, sampleRamp(brass, 0.6));
  body.fillRect(cx - 3, cy + 1, 7, 1, sampleRamp(brass, 0.9));
  body.fillRect(cx - 2, cy - 6, 5, 7, [255, 240, 200], 110);
  body.fillRect(cx - 1, cy - 2, 3, 3, [245, 232, 210]);
  body.fillRect(cx - 1, cy - 5, 3, 3, FLAME_ORANGE);
  body.fillRect(cx - 1, cy - 4, 3, 2, FLAME_GOLD);
  body.fillRect(cx, cy - 4, 1, 2, FLAME_WHITE);
  glow.fillEllipse(cx, cy - 4, 6, 6, FLAME_GOLD, 180, true);
  glow.fillEllipse(cx, cy - 4, 3, 3, FLAME_WHITE, 235);
}

export function drawFlameTip(body: PixelBrush, cx: number, cy: number, t: number): void {
  body.setPx(cx, cy - 6 + (Math.sin(t * 9.3 + cx * 0.4) > 0.2 ? -1 : 0), FLAME_ORANGE);
}

const HEART_ROWS: readonly (readonly [number, number, number])[] = [
  [-1, -2, 1],
  [1, -2, 1],
  [-2, -1, 5],
  [-2, 0, 5],
  [-1, 1, 3],
  [0, 2, 1],
];

export function drawHeart(
  body: PixelBrush,
  glow: PixelBrush,
  cx: number,
  cy: number,
  color: RGB,
): void {
  for (const [dx, dy, w] of HEART_ROWS) {
    body.fillRect(cx + dx, cy + dy, w, 1, color);
    glow.fillRect(cx + dx, cy + dy, w, 1, color, 175);
  }
  body.setPx(cx - 1, cy - 1, [255, 240, 245]);
}

export function drawScreenFrame(body: PixelBrush, glow: PixelBrush, s: ScreenStyle): void {
  const { x, y, w, h, frame, wave, mode } = s;
  for (let cy = 0; cy < y; cy += 1) {
    const shade = (cy & 1) === 0 ? 0.85 : 0.3;
    for (const chain of [x + 14, x + w - 15]) {
      body.setPx(chain, cy, sampleRamp(frame, shade));
      body.setPx(chain + 1, cy, sampleRamp(frame, shade * 0.5));
    }
  }
  body.fillRect(x - 3, y - 3, w + 6, h + 6, sampleRamp(frame, 0.15));
  body.fillRect(x - 2, y - 2, w + 4, h + 4, sampleRamp(frame, 0.55));
  body.fillRect(x - 2, y - 2, w + 4, 1, sampleRamp(frame, 0.95));
  body.fillRect(x - 2, y - 2, 1, h + 4, sampleRamp(frame, 0.82));
  body.fillRect(x - 2, y + h + 1, w + 4, 1, sampleRamp(frame, 0.25));
  body.fillRect(x + w + 1, y - 2, 1, h + 4, sampleRamp(frame, 0.28));
  for (const cx of [x - 2, x + w + 1]) {
    for (const cy of [y - 2, y + h + 1]) {
      body.fillRect(cx - 1, cy - 1, 3, 3, sampleRamp(frame, 0.72));
      body.setPx(cx, cy, [255, 245, 200]);
      if (mode === "cyber_clean") glow.fillRect(cx - 1, cy - 1, 3, 3, wave[0], 200);
    }
  }
  const dim = s.background.map((v) => Math.round(v * 0.8)) as [number, number, number];
  for (let row = 0; row < h; row += 1) {
    body.fillRect(x, y + row, w, 1, (row & 1) === 0 ? s.background : dim);
  }
  if (mode === "cyber_clean") {
    body.strokeRect(x, y, w, h, wave[0], 230);
    glow.strokeRect(x - 1, y - 1, w + 2, h + 2, wave[0], 200);
    glow.strokeRect(x, y, w, h, wave[1], 140);
  } else if (mode === "studio") {
    body.strokeRect(x, y, w, h, wave[0], 170);
    glow.strokeRect(x, y, w, h, wave[0], 110);
  } else {
    body.strokeRect(x, y, w, h, sampleRamp(frame, 0.7), 120);
    glow.strokeRect(x - 1, y - 1, w + 2, h + 2, wave[1], 70);
  }
}

function waveColor(s: ScreenStyle, u: number): RGB {
  return u < 0.46 ? s.wave[0] : u > 0.54 ? s.wave[1] : s.wave[2];
}

/** 글자가 얹히는 실황 화면: 아래쪽에 얇은 파형만 둔다. */
export function drawLiveWave(body: PixelBrush, s: ScreenStyle, heat: number, t: number): void {
  const bars = Math.floor((s.w - 20) / 4);
  for (let i = 0; i < bars; i += 1) {
    const u = i / Math.max(1, bars - 1);
    const env = Math.sin(u * Math.PI) * (0.3 + 0.7 * Math.abs(Math.sin(u * 8 + t * 2.2)));
    const height = Math.max(1, Math.round(env * (3 + heat * 4)));
    body.fillRect(s.x + 10 + i * 4, s.y + s.h - 13 - height, 2, height, waveColor(s, u), 150);
  }
}

/** 글자가 없는 장소 미리보기 화면: 큰 파형을 보여준다. */
export function drawShowcaseWave(
  body: PixelBrush,
  glow: PixelBrush,
  s: ScreenStyle,
  t: number,
): void {
  const mid = s.y + Math.floor(s.h * 0.44);
  const bars = Math.floor((s.w - 20) / 3);
  for (let i = 0; i < bars; i += 1) {
    const u = i / Math.max(1, bars - 1);
    const env = Math.sin(u * Math.PI) * (0.45 + 0.55 * Math.abs(Math.sin(u * 9.5 + t * 1.7)));
    const amp = Math.max(2, Math.round(env * s.h * 0.28));
    const x = s.x + 10 + i * 3;
    body.fillRect(x, mid - amp, 2, amp * 2 + 1, waveColor(s, u));
    body.setPx(x, mid - amp, [255, 255, 255], 140);
    glow.fillRect(x, mid - amp, 2, amp * 2 + 1, waveColor(s, u), 155);
  }
}

export function drawHeatGauge(
  body: PixelBrush,
  glow: PixelBrush,
  s: ScreenStyle,
  heat: number,
): void {
  const x = s.x + 10;
  const y = s.y + s.h - 8;
  const w = s.w - 20;
  const filled = Math.round(w * clamp(heat, 0, 1));
  body.fillRect(x - 1, y - 1, w + 2, 6, [10, 14, 24]);
  for (let px = 0; px < w; px += 4) {
    const on = Math.min(3, Math.max(0, filled - px));
    const at = px / (w - 1);
    const color: RGB = at < 0.45 ? s.wave[2] : at < 0.78 ? [245, 180, 62] : [240, 72, 92];
    if (on < 3) body.fillRect(x + px + on, y, 3 - on, 4, [30, 38, 54]);
    if (on > 0) {
      body.fillRect(x + px, y, on, 4, color);
      body.fillRect(x + px, y, on, 1, [255, 248, 224], 150);
      glow.fillRect(x + px, y, on, 4, color, 155);
    }
  }
}
