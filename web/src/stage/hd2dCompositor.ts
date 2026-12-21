// HD-2D Multi-pass compositor with qualityTier automatic fallback (PERF-001).

import type { PerfQualityTier } from "../protocol/forum";
import { LOGICAL_H, LOGICAL_W, type RGB } from "./pixelCore";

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

export interface Hd2dSceneFrame {
  bgCanvas: HTMLCanvasElement;
  bgBlurCanvas?: HTMLCanvasElement | null;
  stageCanvas: HTMLCanvasElement;
  charCanvas: HTMLCanvasElement;
  emissiveCanvas: HTMLCanvasElement;
  fgCanvas: HTMLCanvasElement;
  dofTop: number;
  dofTopAlpha: number;
  dofBottom: number;
  dofBottomAlpha: number;
  reflectY: number;
  reflectH: number;
  reflectStrength: number;
  reflectRipple: number;
  bloomTightRadius: number;
  bloomTightAlpha: number;
  bloomWideRadius: number;
  bloomWideAlpha: number;
  godRays: readonly GodRay[];
  gradeTint: string;
  gradeBlend: GlobalCompositeOperation;
  vigColor: string;
  vigAlpha: number;
  fxCallback?: (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    sx: number,
    sy: number,
    t: number,
    qualityTier: PerfQualityTier,
  ) => void;
}

export class Hd2dCompositor {
  readonly canvas: HTMLCanvasElement;
  private readonly w: number;
  private readonly h: number;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly bloomTight: HTMLCanvasElement;
  private readonly bloomTightCtx: CanvasRenderingContext2D;
  private readonly bloomWide: HTMLCanvasElement;
  private readonly bloomWideCtx: CanvasRenderingContext2D;
  private readonly blurFg: HTMLCanvasElement;
  private readonly blurFgCtx: CanvasRenderingContext2D;
  private readonly reflCanvas: HTMLCanvasElement;
  private readonly reflCtx: CanvasRenderingContext2D;

  constructor(width: number, height: number) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = width;
    this.canvas.height = height;
    this.w = width;
    this.h = height;
    const ctx = this.canvas.getContext("2d");
    if (!ctx) throw new Error("2D compositor context unavailable");
    this.ctx = ctx;

    this.bloomTight = document.createElement("canvas");
    this.bloomTight.width = LOGICAL_W;
    this.bloomTight.height = LOGICAL_H;
    this.bloomTightCtx = this.requireCtx(this.bloomTight);

    this.bloomWide = document.createElement("canvas");
    this.bloomWide.width = Math.floor(LOGICAL_W / 2);
    this.bloomWide.height = Math.floor(LOGICAL_H / 2);
    this.bloomWideCtx = this.requireCtx(this.bloomWide);

    this.blurFg = document.createElement("canvas");
    this.blurFg.width = LOGICAL_W;
    this.blurFg.height = LOGICAL_H;
    this.blurFgCtx = this.requireCtx(this.blurFg);

    this.reflCanvas = document.createElement("canvas");
    this.reflCanvas.width = LOGICAL_W;
    this.reflCanvas.height = LOGICAL_H;
    this.reflCtx = this.requireCtx(this.reflCanvas);
  }

  private requireCtx(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("offscreen 2D context unavailable");
    return ctx;
  }

  composite(scene: Hd2dSceneFrame, t: number, qualityTier: PerfQualityTier = "full"): void {
    const ctx = this.ctx;
    const W = this.w;
    const H = this.h;
    const sx = W / LOGICAL_W;
    const sy = H / LOGICAL_H;

    ctx.save();
    ctx.clearRect(0, 0, W, H);

    // 1. L0 Far Background (pre-baked DoF blur on full tier avoids per-frame blur!)
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(scene.bgCanvas, 0, 0, W, H);
    if (qualityTier === "full" && scene.dofTop > 0 && scene.bgBlurCanvas) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, H * 0.42);
      ctx.clip();
      ctx.globalAlpha = scene.dofTopAlpha;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(scene.bgBlurCanvas, 0, 0, W, H);
      ctx.restore();
    }

    // 2. Stage base (L1 floor & backdrop trim)
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(scene.stageCanvas, 0, 0, W, H);

    // 3. L2 Stage floor mirror reflection
    if (qualityTier !== "minimal" && scene.reflectStrength > 0 && scene.reflectY > 0) {
      const ry = Math.round(scene.reflectY * sy);
      const rh = Math.round(scene.reflectH * sy);
      this.reflCtx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
      this.reflCtx.save();
      this.reflCtx.translate(0, scene.reflectY * 2);
      this.reflCtx.scale(1, -0.78);
      this.reflCtx.drawImage(scene.charCanvas, 0, 0);
      this.reflCtx.drawImage(scene.emissiveCanvas, 0, 0);
      this.reflCtx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, ry, W, rh);
      ctx.clip();
      ctx.imageSmoothingEnabled = true;
      const slices = qualityTier === "full" ? 22 : 12;
      const sliceH = rh / slices;
      for (let i = 0; i < slices; i += 1) {
        const y0 = ry + i * sliceH;
        const fade = 1 - i / slices;
        const wave = Math.sin(t * 2.2 + i * 0.9) * scene.reflectRipple;
        ctx.globalAlpha = scene.reflectStrength * fade * fade;
        ctx.drawImage(
          this.reflCanvas,
          0,
          y0 / sy,
          LOGICAL_W,
          sliceH / sy,
          wave,
          y0,
          W,
          sliceH + 0.5,
        );
      }
      ctx.restore();
    }

    // 4. L3 Crisp pixel characters & props
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(scene.charCanvas, 0, 0, W, H);

    // 5. L4 Volumetric god rays
    if (qualityTier !== "minimal" && scene.godRays.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      for (const ray of scene.godRays) {
        const grad = ctx.createLinearGradient(ray.x0 * sx, ray.y0 * sy, ray.x1 * sx, ray.y1 * sy);
        grad.addColorStop(0, `rgba(${ray.rgb[0]},${ray.rgb[1]},${ray.rgb[2]},${ray.alpha})`);
        grad.addColorStop(
          0.55,
          `rgba(${ray.rgb[0]},${ray.rgb[1]},${ray.rgb[2]},${(ray.alpha * 0.42).toFixed(3)})`,
        );
        grad.addColorStop(1, `rgba(${ray.rgb[0]},${ray.rgb[1]},${ray.rgb[2]},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo((ray.x0 - ray.w0 / 2) * sx, ray.y0 * sy);
        ctx.lineTo((ray.x0 + ray.w0 / 2) * sx, ray.y0 * sy);
        ctx.lineTo((ray.x1 + ray.w1 / 2) * sx, ray.y1 * sy);
        ctx.lineTo((ray.x1 - ray.w1 / 2) * sx, ray.y1 * sy);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 6. Selective bloom (full: tight + wide; reduced: tight only; minimal: off)
    if (qualityTier !== "minimal") {
      this.bloomTightCtx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
      this.bloomTightCtx.filter = `blur(${scene.bloomTightRadius}px)`;
      this.bloomTightCtx.drawImage(scene.emissiveCanvas, 0, 0);
      this.bloomTightCtx.filter = "none";

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.imageSmoothingEnabled = true;
      ctx.globalAlpha = scene.bloomTightAlpha;
      ctx.drawImage(this.bloomTight, 0, 0, W, H);

      if (qualityTier === "full") {
        this.bloomWideCtx.clearRect(0, 0, this.bloomWide.width, this.bloomWide.height);
        this.bloomWideCtx.filter = `blur(${scene.bloomWideRadius}px)`;
        this.bloomWideCtx.drawImage(
          scene.emissiveCanvas,
          0,
          0,
          this.bloomWide.width,
          this.bloomWide.height,
        );
        this.bloomWideCtx.filter = "none";
        ctx.globalAlpha = scene.bloomWideAlpha;
        ctx.drawImage(this.bloomWide, 0, 0, W, H);
      }
      ctx.restore();
    }

    // 7. Additive FX overlay (rain streaks, sparks, motes)
    if (qualityTier !== "minimal" && scene.fxCallback) {
      scene.fxCallback(ctx, W, H, sx, sy, t, qualityTier);
    }

    // 8. L5 Foreground audience silhouettes + subtle bottom DoF on full tier
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(scene.fgCanvas, 0, 0, W, H);
    if (qualityTier === "full" && scene.dofBottom > 0) {
      this.blurFgCtx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
      this.blurFgCtx.filter = `blur(${scene.dofBottom}px)`;
      this.blurFgCtx.drawImage(scene.fgCanvas, 0, 0);
      this.blurFgCtx.filter = "none";
      ctx.save();
      ctx.globalAlpha = scene.dofBottomAlpha;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.blurFg, 0, 0, W, H);
      ctx.restore();
    }

    // 9. Atmospheric grade & cinematic vignette
    if (qualityTier !== "minimal" && scene.gradeTint) {
      ctx.save();
      ctx.globalCompositeOperation = scene.gradeBlend;
      ctx.fillStyle = scene.gradeTint;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    const vig = ctx.createRadialGradient(W * 0.5, H * 0.46, W * 0.24, W * 0.5, H * 0.5, W * 0.68);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, `rgba(${scene.vigColor},${scene.vigAlpha})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    ctx.restore();
  }
}
