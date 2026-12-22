// 무대 한 장을 480x270 격자에 그린 뒤, 화면 크기에 맞는 정수배로만 키운다(PERF-001).
import type { PerfQualityTier } from "../../protocol/forum";
import { createLayer, LOGICAL_W } from "../raster/surface";
import type { VenueScene } from "../venues/scene";
import type { ParticleField } from "./particles";

const MAX_SCALE = 4;

type SceneState = Parameters<VenueScene["render"]>[1];

export class Compositor {
  readonly canvas: HTMLCanvasElement;
  private readonly frame = createLayer();
  private readonly out: CanvasRenderingContext2D;

  constructor(scale: number) {
    this.out = createLayer(this.frame.canvas.width * scale, this.frame.canvas.height * scale);
    this.canvas = this.out.canvas;
  }

  /** 보이는 폭(기기 픽셀)보다 작지 않은 정수배를 고른다. 바뀌었으면 true. */
  fit(devicePixels: number): boolean {
    const scale = Math.max(1, Math.min(MAX_SCALE, Math.ceil(devicePixels / LOGICAL_W - 0.02)));
    if (this.canvas.width === LOGICAL_W * scale) return false;
    this.canvas.width = LOGICAL_W * scale;
    this.canvas.height = this.frame.canvas.height * scale;
    return true;
  }

  composite(
    scene: VenueScene,
    state: SceneState,
    t: number,
    tier: PerfQualityTier,
    particles?: ParticleField,
  ): void {
    scene.render(this.frame, state, t, tier);
    if (particles?.active) particles.draw(this.frame);
    this.out.imageSmoothingEnabled = false;
    this.out.drawImage(this.frame.canvas, 0, 0, this.canvas.width, this.canvas.height);
  }
}
