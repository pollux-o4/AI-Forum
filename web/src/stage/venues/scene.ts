// 장소 하나의 장면 엔진: 움직이지 않는 것은 빛까지 칠해 한 번만 굽고, 프레임마다 순서대로 겹친다.
import type { CharacterActionState, PerfQualityTier } from "../../protocol/forum";
import { DESK, type Mark, PODIUM, type Point } from "../cast/blocking";
import { FIGURE } from "../cast/figure";
import {
  AUDIENCE_ORIGIN,
  type AudiencePose,
  audiencePoseAt,
  bakeAudienceSprite,
  getActorSprite,
  poseAt,
} from "../cast/sprites";
import { lightPlate } from "../raster/light";
import { Plate } from "../raster/plate";
import {
  createLayer,
  hash2,
  LayerBrush,
  LOGICAL_H,
  LOGICAL_W,
  type RGB,
  toCanvas,
} from "../raster/surface";
import { bakeHalo, bakeShafts, Spotlight } from "./air";
import { drawEmote } from "./emotes";
import { drawHeart, drawHeatGauge, drawLiveWave, drawShowcaseWave } from "./props";
import type { Halo, Plane, Swayer, Venue } from "./venue";

export interface ActorView {
  mark: Mark;
  at: Point;
  state: CharacterActionState;
  walking: boolean;
  held: boolean;
  /** 바닥에서 떠 있는 높이(끌기·뛰어오르기). */
  lift: number;
}

interface SceneState {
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

/** 단계마다 덜 중요한 장식부터 뺀다(PERF-001). */
const DETAIL: Record<PerfQualityTier, { air: boolean; sway: boolean; density: number }> = {
  full: { air: true, sway: true, density: 1 },
  reduced: { air: true, sway: false, density: 0.5 },
  minimal: { air: false, sway: false, density: 0 },
};

const SHADOW: RGB = [10, 6, 14];
const SWAY_STEP = 3;
const APPLAUSE_HEARTS = Array.from({ length: 5 }, (_, i) => ({
  x: 68 + i * 86 + (i % 2) * 18,
  offset: i * 26,
  color: (i % 2 === 0 ? [251, 113, 133] : [251, 191, 36]) as RGB,
}));

function drawArc(brush: LayerBrush, from: Point, to: Point, t: number): void {
  const segments = 10;
  let px = from.x;
  let py = from.y;
  for (let i = 1; i <= segments; i += 1) {
    const f = i / segments;
    const jitter = i === segments ? 0 : (hash2(i, Math.floor(t * 14), 808) - 0.5) * 10;
    const nx = Math.round(from.x + (to.x - from.x) * f);
    const ny = Math.round(from.y + (to.y - from.y) * f - Math.sin(f * Math.PI) * 18 + jitter);
    brush.drawLine(px, py + 1, nx, ny + 1, [226, 58, 74]);
    brush.drawLine(px, py - 1, nx, ny - 1, [255, 150, 82], 170);
    brush.drawLine(px, py, nx, ny, [255, 244, 200]);
    px = nx;
    py = ny;
  }
}

export class VenueScene {
  private readonly set: HTMLCanvasElement;
  private readonly board: HTMLCanvasElement;
  private readonly podium: HTMLCanvasElement;
  private readonly desk: HTMLCanvasElement;
  private readonly front: HTMLCanvasElement;
  private readonly shafts: HTMLCanvasElement;
  private readonly spotlight: Spotlight;
  private readonly halos: readonly { halo: Halo; image: HTMLCanvasElement }[];
  private readonly swayers: readonly { swayer: Swayer; image: HTMLCanvasElement }[];
  private readonly crowd = createLayer();
  private readonly crowdSprites = new Map<string, HTMLCanvasElement>();
  private crowdKey = "";

  constructor(readonly venue: Venue) {
    this.set = this.bake((p) => venue.paintSet(p));
    this.board = this.bake((p) => venue.paintBoard(p));
    this.podium = this.bake((p) => venue.paintPodium(p));
    this.desk = this.bake((p) => venue.paintDesk(p));
    this.front = this.bake((p) => venue.paintFront(p));
    this.shafts = bakeShafts(venue.shafts);
    this.spotlight = new Spotlight(venue.spot);
    this.halos = venue.halos.map((halo) => ({ halo, image: bakeHalo(halo) }));
    this.swayers = venue.swayers.map((swayer) => ({
      swayer,
      image: this.bake((p) => swayer.paint(p), swayer.x, swayer.y, swayer.w, swayer.h),
    }));
  }

  render(ctx: CanvasRenderingContext2D, state: SceneState, t: number, tier: PerfQualityTier): void {
    const detail = DETAIL[tier];
    const brush = brushFor(ctx);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(this.set, 0, 0);
    this.drawPlane(brush, "back", t, detail);
    if (detail.air) {
      ctx.globalCompositeOperation = "screen";
      // 구름이 지나듯 천천히, 눈에 띄지 않는 단계로 밝기가 변한다.
      ctx.globalAlpha = 0.86 + Math.round(Math.sin(t * 0.35) * 3) * 0.045;
      ctx.drawImage(this.shafts, 0, 0);
      ctx.globalAlpha = 1;
      this.spotlight.draw(ctx, state.spotlight);
      ctx.globalCompositeOperation = "source-over";
    }
    this.drawScreen(brush, state, t);
    this.drawPlane(brush, "prop", t, detail);
    this.drawCast(brush, state, t);
    if (state.rebuttal) drawArc(brush, state.rebuttal.from, state.rebuttal.to, t);
    if (detail.air) this.drawHalos(ctx, t);
    this.drawPlane(brush, "front", t, detail);
    ctx.drawImage(this.front, 0, 0);
    this.updateCrowd(state.applause, t);
    ctx.drawImage(this.crowd.canvas, 0, 0);
    if (state.hearts) {
      for (const heart of APPLAUSE_HEARTS) {
        const y = Math.round(252 - ((t * 28 + heart.offset) % 116));
        drawHeart(brush, Math.round(heart.x + Math.sin(t * 2.5) * 4), y, heart.color);
      }
    }
  }

  private bake(
    paint: (plate: Plate) => void,
    x = 0,
    y = 0,
    w = LOGICAL_W,
    h = LOGICAL_H,
  ): HTMLCanvasElement {
    const plate = new Plate(w, h);
    paint(plate);
    return toCanvas(lightPlate(plate, this.venue.rig, x, y), w, h);
  }

  private drawPlane(
    brush: LayerBrush,
    plane: Plane,
    t: number,
    detail: { sway: boolean; density: number },
  ): void {
    for (const { swayer, image } of this.swayers) {
      if (swayer.plane !== plane) continue;
      const { x, y, w, h, amp, phase, root } = swayer;
      if (!detail.sway) {
        brush.ctx.drawImage(image, x, y);
        continue;
      }
      // 돌풍이 왼쪽에서 오른쪽으로 지나간다. 모두 같은 바람을 읽는다.
      const gust = Math.sin(t * 0.9 - x * 0.012 + phase * 0.3) + Math.sin(t * 1.7 + phase) * 0.35;
      for (let row = 0; row < h; row += SWAY_STEP) {
        const reach = root === "top" ? row / h : 1 - row / h;
        const dx = Math.round(gust * amp * reach * reach);
        const rows = Math.min(SWAY_STEP, h - row);
        brush.ctx.drawImage(image, 0, row, w, rows, x + dx, y + row, w, rows);
      }
    }
    this.venue.live(brush, plane, t, detail.density);
  }

  private drawScreen(brush: LayerBrush, state: SceneState, t: number): void {
    const { screen } = this.venue;
    brush.ctx.drawImage(this.board, 0, 0);
    brush.fillRect(screen.x, screen.y, screen.w, screen.h, screen.background);
    if (state.showcase) drawShowcaseWave(brush, screen, t);
    else drawLiveWave(brush, screen, state.heat, t);
    drawHeatGauge(brush, screen, state.heat);
  }

  private drawHalos(ctx: CanvasRenderingContext2D, t: number): void {
    ctx.globalCompositeOperation = "screen";
    for (const [i, { halo, image }] of this.halos.entries()) {
      ctx.globalAlpha = halo.flicker && hash2(Math.floor(t * 6), i, 44) > 0.72 ? 0.8 : 1;
      ctx.drawImage(image, halo.x - halo.radius, halo.y - halo.radius);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  /** 발끝이 무대 앞쪽에 있을수록 나중에 그려 앞에 보이게 한다. */
  private drawCast(brush: LayerBrush, state: SceneState, t: number): void {
    const { ctx } = brush;
    const items = state.actors.map((actor, index) => ({
      depth: actor.held ? Number.POSITIVE_INFINITY : actor.at.y,
      draw: () => this.drawActor(brush, actor, index, t),
    }));
    items.push({ depth: DESK.frontY - 0.5, draw: () => ctx.drawImage(this.desk, 0, 0) });
    items.push({ depth: PODIUM.y + 0.5, draw: () => ctx.drawImage(this.podium, 0, 0) });
    items.sort((a, b) => a.depth - b.depth);

    brush.fillEllipse(DESK.x + DESK.w / 2 + 5, 194, 97, 3, SHADOW, 110);
    brush.fillEllipse(PODIUM.x + 5, 195, 21, 3, SHADOW, 110);
    for (const { at, lift, mark } of state.actors) {
      if (mark.seated && at.y === mark.home.y && lift === 0) continue;
      const shrink = Math.min(5, lift * 0.4);
      brush.fillEllipse(at.x + 3, at.y + 1, 13 - shrink, 2.6 - shrink * 0.2, SHADOW, 120);
    }
    for (const item of items) item.draw();
  }

  private drawActor(brush: LayerBrush, actor: ActorView, index: number, t: number): void {
    const { mark, state, walking } = actor;
    const x = Math.round(actor.at.x);
    const y = Math.round(actor.at.y);
    const atHome = x === mark.home.x && y === mark.home.y;
    const seated = mark.seated && atHome && actor.lift === 0;
    const pose = poseAt(mark.variant, this.venue.id, state, seated, walking, t, index * 1.7);
    // 말하지 않을 때의 느린 숨쉬기. 배우마다 박자가 다르다.
    const breath = !walking && Math.sin(t * 1.9 + index * 2.1) > 0.55 ? 1 : 0;
    const top = y - FIGURE.footY - Math.round(actor.lift) + breath;
    brush.ctx.drawImage(getActorSprite(pose, this.venue.castRig), x - FIGURE.footX, top);
    drawEmote(brush, state, x + 13, top + (seated ? 7 : 5), t + index * 0.6);
  }

  private updateCrowd(applause: boolean, t: number): void {
    const poses = this.venue.audience.map((member) =>
      audiencePoseAt(
        member.claps === "always" || (applause && member.claps === "on_applause"),
        member.variant,
        t,
      ),
    );
    const key = poses.map((pose) => `${pose.lift}${pose.hand}`).join();
    if (key === this.crowdKey) return;
    this.crowdKey = key;
    this.crowd.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
    this.venue.audience.forEach((member, i) => {
      const x = member.x - AUDIENCE_ORIGIN.x;
      this.crowd.drawImage(this.crowdSprite(i, poses[i]), x, member.y - AUDIENCE_ORIGIN.y);
    });
  }

  private crowdSprite(index: number, pose: AudiencePose): HTMLCanvasElement {
    const key = `${index}|${pose.lift}|${pose.hand}`;
    let sprite = this.crowdSprites.get(key);
    if (!sprite) {
      sprite = bakeAudienceSprite(this.venue.audience[index], pose);
      this.crowdSprites.set(key, sprite);
    }
    return sprite;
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
