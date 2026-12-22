// 여러 장소가 함께 쓰는 소품과 전광판.
import type { Ink, Plate } from "../raster/plate";
import { clamp, type PixelBrush, type RGB } from "../raster/surface";
import type { ScreenStyle } from "./venue";

const HEART_ROWS: readonly (readonly [number, number, number])[] = [
  [-1, -2, 1],
  [1, -2, 1],
  [-2, -1, 5],
  [-2, 0, 5],
  [-1, 1, 3],
  [0, 2, 1],
];

export function drawHeart(body: PixelBrush, cx: number, cy: number, color: RGB): void {
  for (const [dx, dy, w] of HEART_ROWS) {
    body.fillRect(cx + dx, cy + dy, w, 1, color);
  }
  body.setPx(cx - 1, cy - 1, [255, 240, 245]);
}

/** 사슬에 매달린 전광판. 화면 안쪽은 글자가 얹히도록 어둡고 고르게 둔다. */
export function paintBoard(p: Plate, s: ScreenStyle, frame: Ink): void {
  const { x, y, w, h } = s;
  for (const chain of [x + 16, x + w - 17]) {
    for (let cy = 0; cy < y - 4; cy += 1) {
      p.put(chain, cy, frame, cy % 4 < 2 ? 0.1 : -0.15);
      if (cy % 4 < 2) p.put(chain + 1, cy, frame, -0.1);
    }
  }
  const body = { ...frame, z: frame.z - 0.01 };
  p.rect(x - 5, y - 5, w + 10, h + 10, body, (px, py, o) => {
    const left = px - x + 5;
    const top = py - y + 5;
    const right = x + w + 4 - px;
    const bottom = y + h + 4 - py;
    const depth = Math.min(left, top, right, bottom);
    if (depth === top) o.ny = -0.7;
    else if (depth === bottom) o.ny = 0.7;
    else o.nx = depth === left ? -0.7 : 0.7;
    if (depth > 2) {
      o.nx *= -1;
      o.ny *= -1;
      o.tone = -0.06;
    }
    if (depth === 2) o.tone = 0.14;
  });
  p.rect(x, y, w, h, { ramp: [s.background], tone: 0, z: frame.z, unlit: true });
  for (const cx of [x - 3, x + w + 2]) {
    for (const cy of [y - 3, y + h + 2]) p.ball(cx, cy, 3, 3, { ...body, tone: body.tone + 0.18 });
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
export function drawShowcaseWave(body: PixelBrush, s: ScreenStyle, t: number): void {
  const mid = s.y + Math.floor(s.h * 0.44);
  const bars = Math.floor((s.w - 20) / 3);
  for (let i = 0; i < bars; i += 1) {
    const u = i / Math.max(1, bars - 1);
    const env = Math.sin(u * Math.PI) * (0.45 + 0.55 * Math.abs(Math.sin(u * 9.5 + t * 1.7)));
    const amp = Math.max(2, Math.round(env * s.h * 0.28));
    const x = s.x + 10 + i * 3;
    body.fillRect(x, mid - amp, 2, amp * 2 + 1, waveColor(s, u));
    body.setPx(x, mid - amp, [255, 255, 255], 140);
  }
}

export function drawHeatGauge(body: PixelBrush, s: ScreenStyle, heat: number): void {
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
    }
  }
}
