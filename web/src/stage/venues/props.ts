// 전광판 안에서 매 프레임 움직이는 파형과 열기 막대, 박수 하트.
import { clamp, createLayer, LayerBrush, type PixelBrush, type RGB } from "../raster/surface";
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

/** 토론 열기 막대. 채워진 칸이 바뀔 때만 다시 그린다. */
export class HeatGauge {
  private readonly layer: CanvasRenderingContext2D;
  private readonly brush: LayerBrush;
  private shown = -1;

  constructor(private readonly screen: ScreenStyle) {
    this.layer = createLayer(screen.w - 18, 6);
    this.brush = new LayerBrush(this.layer);
  }

  draw(ctx: CanvasRenderingContext2D, heat: number): void {
    const { x, y, w, h } = this.screen;
    const filled = Math.round((w - 20) * clamp(heat, 0, 1));
    if (filled !== this.shown) {
      this.shown = filled;
      this.paint(w - 20, filled);
    }
    ctx.drawImage(this.layer.canvas, x + 9, y + h - 9);
  }

  private paint(w: number, filled: number): void {
    const { brush } = this;
    brush.fillRect(0, 0, w + 2, 6, [10, 14, 24]);
    for (let px = 0; px < w; px += 4) {
      const on = Math.min(3, Math.max(0, filled - px));
      const at = px / (w - 1);
      const color: RGB =
        at < 0.45 ? this.screen.wave[2] : at < 0.78 ? [245, 180, 62] : [240, 72, 92];
      if (on < 3) brush.fillRect(1 + px + on, 1, 3 - on, 4, [30, 38, 54]);
      if (on > 0) {
        brush.fillRect(1 + px, 1, on, 4, color);
        brush.fillRect(1 + px, 1, on, 1, [255, 248, 224], 150);
      }
    }
  }
}
