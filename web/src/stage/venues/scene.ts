// 장소 하나의 장면 엔진: 움직이지 않는 것은 빛까지 칠해 한 번만 굽고, 프레임마다 순서대로 겹친다.
import type { PerfQualityTier } from "../../protocol/forum";
import type { Point } from "../cast/blocking";
import { Plate } from "../raster/plate";
import { hash2, LayerBrush, type RGB } from "../raster/surface";
import { bakeLayerInBands, drawLayer, type Layer } from "../render/layer";
import { bakeHalo, bakeShafts, Spotlight } from "./air";
import { type ActorView, CastPainter, drawArc } from "./castPainter";
import { Crowd } from "./crowd";
import { drawHeart, drawLiveWave, drawShowcaseWave, HeatGauge } from "./props";
import { SwayLayer } from "./sway";
import type { Halo, Plane, Venue } from "./venue";

export interface SceneState {
  actors: readonly ActorView[];
  /** 0..1 */
  heat: number;
  applause: boolean;
  hearts: boolean;
  rebuttal: { from: Point; to: Point } | null;
  /** 주 조명이 비추는 바닥 위치 */
  spotlight: Point;
  /** 글자를 얹지 않는 장소 미리보기인지 */
  showcase: boolean;
}

interface Detail {
  air: boolean;
  sway: boolean;
  density: number;
}

/** 단계마다 덜 중요한 장식부터 뺀다(PERF-001). */
const DETAIL: Record<PerfQualityTier, Detail> = {
  full: { air: true, sway: true, density: 1 },
  reduced: { air: true, sway: false, density: 0.5 },
  minimal: { air: false, sway: false, density: 0 },
};

const APPLAUSE_HEARTS = Array.from({ length: 5 }, (_, i) => ({
  x: 68 + i * 86 + (i % 2) * 18,
  offset: i * 26,
  color: (i % 2 === 0 ? [251, 113, 133] : [251, 191, 36]) as RGB,
}));

interface BakedScene {
  set: Layer;
  board: Layer;
  front: Layer;
  shafts: HTMLCanvasElement;
  halos: readonly { halo: Halo; image: HTMLCanvasElement }[];
  swayers: readonly SwayLayer[];
  cast: CastPainter;
}

/** 장면을 한 겹씩 굽는다. 멈춘 자리마다 부르는 쪽이 화면에 차례를 넘길 수 있다. */
export function* bakeScene(venue: Venue): Generator<void, VenueScene> {
  const { rig } = venue;
  const plate = new Plate();
  yield* venue.paintSet(plate);
  yield;
  const set = yield* bakeLayerInBands(plate, rig);
  yield;
  function* bake(paint: (plate: Plate) => void): Generator<void, Layer> {
    plate.clear();
    paint(plate);
    const layer = yield* bakeLayerInBands(plate, rig);
    yield;
    return layer;
  }
  const board = yield* bake(venue.paintBoard);
  const podium = yield* bake(venue.paintPodium);
  const desk = yield* bake(venue.paintDesk);
  const front = yield* bake(venue.paintFront);
  const swayers: SwayLayer[] = [];
  for (const swayer of venue.swayers) {
    swayers.push(new SwayLayer(swayer, rig));
    yield;
  }
  const shafts = bakeShafts(venue.shafts);
  yield;
  const halos = venue.halos.map((halo) => ({ halo, image: bakeHalo(halo) }));
  yield;
  const cast = new CastPainter(venue.id, venue.castRig, desk, podium);
  yield;
  return new VenueScene(venue, {
    set,
    board,
    front,
    swayers,
    shafts,
    halos,
    cast,
  });
}

export class VenueScene {
  private readonly spotlight: Spotlight;
  private readonly crowd: Crowd;
  private readonly gauge: HeatGauge;

  constructor(
    readonly venue: Venue,
    private readonly baked: BakedScene,
  ) {
    this.spotlight = new Spotlight(venue.spot);
    this.crowd = new Crowd(venue.audience);
    this.gauge = new HeatGauge(venue.screen);
  }

  render(ctx: CanvasRenderingContext2D, state: SceneState, t: number, tier: PerfQualityTier): void {
    const detail = DETAIL[tier];
    const brush = brushFor(ctx);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    drawLayer(ctx, this.baked.set);
    this.drawPlane(brush, "back", t, detail);
    if (detail.air) this.drawAir(ctx, state.spotlight, t);
    this.drawScreen(brush, state, t);
    this.drawPlane(brush, "prop", t, detail);
    this.baked.cast.draw(brush, state.actors, t);
    if (state.rebuttal) drawArc(brush, state.rebuttal.from, state.rebuttal.to, t);
    if (detail.air) this.drawHalos(ctx, t);
    this.drawPlane(brush, "front", t, detail);
    drawLayer(ctx, this.baked.front);
    this.crowd.draw(ctx, state.applause, t);
    if (state.hearts) drawHearts(brush, t);
  }

  private drawPlane(brush: LayerBrush, plane: Plane, t: number, detail: Detail): void {
    for (const layer of this.baked.swayers) {
      if (layer.plane === plane) layer.draw(brush.ctx, t, !detail.sway);
    }
    this.venue.live(brush, plane, t, detail.density);
  }

  private drawAir(ctx: CanvasRenderingContext2D, spotlight: Point, t: number): void {
    ctx.globalCompositeOperation = "screen";
    // 구름이 지나듯 천천히, 눈에 띄지 않는 단계로 밝기가 변한다.
    ctx.globalAlpha = 0.86 + Math.round(Math.sin(t * 0.35) * 3) * 0.045;
    ctx.drawImage(this.baked.shafts, 0, 0);
    ctx.globalAlpha = 1;
    this.spotlight.draw(ctx, spotlight);
    ctx.globalCompositeOperation = "source-over";
  }

  private drawScreen(brush: LayerBrush, state: SceneState, t: number): void {
    const { screen } = this.venue;
    drawLayer(brush.ctx, this.baked.board);
    brush.fillRect(screen.x, screen.y, screen.w, screen.h, screen.background);
    if (state.showcase) drawShowcaseWave(brush, screen, t);
    else drawLiveWave(brush, screen, state.heat, t);
    this.gauge.draw(brush.ctx, state.heat);
  }

  private drawHalos(ctx: CanvasRenderingContext2D, t: number): void {
    ctx.globalCompositeOperation = "screen";
    for (const [i, { halo, image }] of this.baked.halos.entries()) {
      ctx.globalAlpha = halo.flicker && hash2(Math.floor(t * 6), i, 44) > 0.72 ? 0.8 : 1;
      ctx.drawImage(image, halo.x - halo.radius, halo.y - halo.radius);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }
}

function drawHearts(brush: LayerBrush, t: number): void {
  for (const heart of APPLAUSE_HEARTS) {
    const y = Math.round(252 - ((t * 28 + heart.offset) % 116));
    drawHeart(brush, Math.round(heart.x + Math.sin(t * 2.5) * 4), y, heart.color);
  }
}

const brushes = new WeakMap<CanvasRenderingContext2D, LayerBrush>();
function brushFor(ctx: CanvasRenderingContext2D): LayerBrush {
  let brush = brushes.get(ctx);
  if (!brush) {
    brush = new LayerBrush(ctx);
    brushes.set(ctx, brush);
  }
  return brush;
}
