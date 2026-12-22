// HD-2D 합성기: 장면 레이어에 반사·조명·번짐·심도를 더해 한 장으로 만든다(PERF-001).
// 시간에 따라 변하지 않는 결과는 모두 보관하고, 입력이 바뀐 번짐만 다시 계산한다.
import type { PerfQualityTier } from "../../protocol/forum";
import type { Point } from "../cast/blocking";
import { createLayer, LOGICAL_H, LOGICAL_W } from "../raster/surface";
import type { SceneLayers } from "../venues/scene";
import type { GodRay, Venue } from "../venues/venue";
import type { ParticleField } from "./particles";

interface QualityPasses {
  reflectionSlices: number;
  lights: boolean;
  wideBloom: boolean;
  depthOfField: boolean;
  airDensity: number;
}

const PASSES: Record<PerfQualityTier, QualityPasses> = {
  full: { reflectionSlices: 22, lights: true, wideBloom: true, depthOfField: true, airDensity: 1 },
  reduced: {
    reflectionSlices: 12,
    lights: true,
    wideBloom: false,
    depthOfField: false,
    airDensity: 0.5,
  },
  minimal: {
    reflectionSlices: 0,
    lights: false,
    wideBloom: false,
    depthOfField: false,
    airDensity: 0,
  },
};

const REFLECT_Y = 194;
const REFLECT_H = 18;

/** 원본이 바뀌었을 때만 다시 흐리는 레이어. */
class BlurCache {
  private readonly ctx: CanvasRenderingContext2D;
  private key = "";

  constructor(
    private readonly w: number,
    private readonly h: number,
  ) {
    this.ctx = createLayer(w, h);
  }

  get(source: HTMLCanvasElement, radius: number, version: string): HTMLCanvasElement {
    if (version !== this.key) {
      this.key = version;
      this.ctx.clearRect(0, 0, this.w, this.h);
      this.ctx.filter = `blur(${radius}px)`;
      this.ctx.drawImage(source, 0, 0, this.w, this.h);
      this.ctx.filter = "none";
    }
    return this.ctx.canvas;
  }
}

interface StaticPlates {
  set: HTMLCanvasElement;
  lights: HTMLCanvasElement;
  vignette: HTMLCanvasElement;
}

export class Compositor {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly reflection = createLayer();
  private readonly bloomTight = new BlurCache(LOGICAL_W, LOGICAL_H);
  private readonly bloomWide = new BlurCache(LOGICAL_W / 2, LOGICAL_H / 2);
  private readonly audienceBlur = new BlurCache(LOGICAL_W, LOGICAL_H);
  private readonly plates = new Map<string, StaticPlates>();

  constructor(private readonly scale: number) {
    this.ctx = createLayer(LOGICAL_W * scale, LOGICAL_H * scale);
    this.canvas = this.ctx.canvas;
  }

  /** @param spotlight 주 조명이 비추는 바닥 위치 */
  composite(scene: SceneLayers, spotlight: Point, t: number, tier: PerfQualityTier): void {
    const { ctx, scale } = this;
    const { look } = scene.venue;
    const pass = PASSES[tier];
    const plates = this.platesFor(scene, pass.depthOfField);
    const { width: W, height: H } = this.canvas;

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(plates.set, 0, 0);
    if (pass.reflectionSlices > 0) this.drawReflection(scene, pass.reflectionSlices, t);
    ctx.drawImage(scene.cast, 0, 0, W, H);

    if (pass.lights) {
      ctx.globalCompositeOperation = "screen";
      ctx.drawImage(plates.lights, 0, 0, W, H);
      this.drawBeam(ctx, scale, { ...look.keyLight, x1: spotlight.x, y1: spotlight.y + 4 });

      ctx.globalCompositeOperation = "lighter";
      ctx.imageSmoothingEnabled = true;
      const version = `${scene.venue.id}${scene.glowVersion}`;
      ctx.globalAlpha = look.bloomTightAlpha;
      ctx.drawImage(this.bloomTight.get(scene.glow, look.bloomTightRadius, version), 0, 0, W, H);
      if (pass.wideBloom) {
        ctx.globalAlpha = look.bloomWideAlpha;
        ctx.drawImage(this.bloomWide.get(scene.glow, look.bloomWideRadius, version), 0, 0, W, H);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      ctx.save();
      scene.venue.drawAir(ctx, scale, t, pass.airDensity);
      ctx.restore();
    }

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(scene.audience, 0, 0, W, H);
    if (pass.depthOfField) {
      const version = `${scene.venue.id}${scene.audienceVersion}`;
      ctx.globalAlpha = look.dofBottomAlpha;
      ctx.imageSmoothingEnabled = true;
      const blurred = this.audienceBlur.get(scene.audience, look.dofBottomRadius, version);
      ctx.drawImage(blurred, 0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    if (pass.lights) {
      ctx.globalCompositeOperation = look.gradeBlend;
      ctx.fillStyle = look.gradeTint;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = "source-over";
    }
    ctx.drawImage(plates.vignette, 0, 0);
  }

  drawParticles(field: ParticleField): void {
    field.draw(this.ctx, this.scale);
  }

  private drawReflection(scene: SceneLayers, slices: number, t: number): void {
    const { ctx, scale, reflection } = this;
    const { reflectStrength, reflectRipple } = scene.venue.look;
    reflection.setTransform(1, 0, 0, 1, 0, 0);
    reflection.clearRect(0, REFLECT_Y, LOGICAL_W, REFLECT_H);
    reflection.setTransform(1, 0, 0, -0.78, 0, REFLECT_Y * 2);
    reflection.drawImage(scene.cast, 0, 0);
    reflection.drawImage(scene.glow, 0, 0);

    ctx.imageSmoothingEnabled = true;
    const h = REFLECT_H / slices;
    for (let i = 0; i < slices; i += 1) {
      const y = REFLECT_Y + i * h;
      const fade = 1 - i / slices;
      ctx.globalAlpha = reflectStrength * fade * fade;
      const wave = Math.sin(t * 2.2 + i * 0.9) * reflectRipple;
      const { canvas } = reflection;
      ctx.drawImage(canvas, 0, y, LOGICAL_W, h, wave, y * scale, this.canvas.width, h * scale);
    }
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = false;
  }

  private drawBeam(ctx: CanvasRenderingContext2D, scale: number, ray: GodRay): void {
    const [r, g, b] = ray.rgb;
    const gradient = ctx.createLinearGradient(
      ray.x0 * scale,
      ray.y0 * scale,
      ray.x1 * scale,
      ray.y1 * scale,
    );
    gradient.addColorStop(0, `rgba(${r},${g},${b},${ray.alpha})`);
    gradient.addColorStop(0.55, `rgba(${r},${g},${b},${ray.alpha * 0.42})`);
    gradient.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo((ray.x0 - ray.w0 / 2) * scale, ray.y0 * scale);
    ctx.lineTo((ray.x0 + ray.w0 / 2) * scale, ray.y0 * scale);
    ctx.lineTo((ray.x1 + ray.w1 / 2) * scale, ray.y1 * scale);
    ctx.lineTo((ray.x1 - ray.w1 / 2) * scale, ray.y1 * scale);
    ctx.fill();
  }

  private platesFor(scene: SceneLayers, depthOfField: boolean): StaticPlates {
    const key = `${scene.venue.id}|${depthOfField}`;
    let plates = this.plates.get(key);
    if (!plates) {
      plates = {
        set: this.bakeSet(scene, depthOfField),
        lights: this.bakeLights(scene.venue),
        vignette: this.bakeVignette(scene.venue),
      };
      this.plates.set(key, plates);
    }
    return plates;
  }

  private bakeSet(scene: SceneLayers, depthOfField: boolean): HTMLCanvasElement {
    const { width: W, height: H } = this.canvas;
    const { look } = scene.venue;
    const ctx = createLayer(W, H);
    ctx.drawImage(scene.backdrop, 0, 0, W, H);
    if (depthOfField) {
      const blur = new BlurCache(LOGICAL_W, LOGICAL_H);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, H * 0.42);
      ctx.clip();
      ctx.globalAlpha = look.dofTopAlpha;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(blur.get(scene.backdrop, look.dofTopRadius, "bake"), 0, 0, W, H);
      ctx.restore();
    }
    ctx.drawImage(scene.floor, 0, 0, W, H);
    return ctx.canvas;
  }

  /** screen 합성은 결합법칙이 성립해, 고정 조명을 검은 판에 미리 합쳐도 결과가 같다. */
  private bakeLights(venue: Venue): HTMLCanvasElement {
    const ctx = createLayer(this.canvas.width, this.canvas.height);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.globalCompositeOperation = "screen";
    for (const ray of venue.look.fillLights) this.drawBeam(ctx, this.scale, ray);
    return ctx.canvas;
  }

  private bakeVignette(venue: Venue): HTMLCanvasElement {
    const { width: W, height: H } = this.canvas;
    const ctx = createLayer(W, H);
    const { vigColor, vigAlpha } = venue.look;
    const gradient = ctx.createRadialGradient(W / 2, H * 0.46, W * 0.24, W / 2, H / 2, W * 0.68);
    gradient.addColorStop(0, `rgba(${vigColor}, 0)`);
    gradient.addColorStop(1, `rgba(${vigColor}, ${vigAlpha})`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);
    return ctx.canvas;
  }
}
