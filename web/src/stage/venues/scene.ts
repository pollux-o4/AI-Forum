// 장소 하나의 장면 엔진: 정적 레이어를 한 번 굽고, 프레임마다 바뀌는 것만 순서대로 찍는다.
import type { CharacterActionState } from "../../protocol/forum";
import { DESK, type Mark, PODIUM, type Point } from "../cast/blocking";
import {
  AUDIENCE_ORIGIN,
  type AudiencePose,
  audiencePoseAt,
  bakeAudienceSprite,
  getActorSprite,
  poseAt,
  type Sprite,
} from "../cast/sprites";
import {
  createLayer,
  hash2,
  LayerBrush,
  type PixelBrush,
  PixelSurface,
  type RGB,
} from "../raster/surface";
import { drawEmote } from "./emotes";
import { drawHeart, drawHeatGauge, drawLiveWave, drawScreenFrame, drawShowcaseWave } from "./props";
import type { Painter, Venue } from "./venue";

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
  /** 글자를 얹지 않는 장소 미리보기인지 */
  showcase: boolean;
}

export interface SceneLayers {
  venue: Venue;
  backdrop: HTMLCanvasElement;
  floor: HTMLCanvasElement;
  cast: HTMLCanvasElement;
  glow: HTMLCanvasElement;
  /** 발광 레이어가 바뀔 때만 달라지는 값. */
  glowVersion: number;
  audience: HTMLCanvasElement;
  audienceVersion: number;
}

const SHADOW: RGB = [6, 5, 10];
const APPLAUSE_HEARTS = Array.from({ length: 5 }, (_, i) => ({
  x: 68 + i * 86 + (i % 2) * 18,
  offset: i * 26,
  color: (i % 2 === 0 ? [251, 113, 133] : [251, 191, 36]) as RGB,
}));

function bake(paint?: Painter): Sprite {
  const body = new PixelSurface();
  const glow = new PixelSurface();
  paint?.(body, glow);
  return { body: body.commit(), glow: glow.commit() };
}

function drawArc(body: PixelBrush, glow: PixelBrush, from: Point, to: Point, t: number): void {
  const segments = 10;
  let px = from.x;
  let py = from.y;
  for (let i = 1; i <= segments; i += 1) {
    const f = i / segments;
    const jitter = i === segments ? 0 : (hash2(i, Math.floor(t * 14), 808) - 0.5) * 10;
    const nx = Math.round(from.x + (to.x - from.x) * f);
    const ny = Math.round(from.y + (to.y - from.y) * f - Math.sin(f * Math.PI) * 18 + jitter);
    body.drawLine(px, py, nx, ny, [255, 238, 175]);
    glow.drawLine(px, py, nx, ny, [255, 52, 92]);
    glow.drawLine(px, py - 1, nx, ny - 1, [255, 200, 92], 195);
    px = nx;
    py = ny;
  }
  glow.fillEllipse(from.x, from.y, 5, 5, [255, 92, 120], 225);
  glow.fillEllipse(to.x, to.y, 5, 5, [255, 210, 100], 235);
}

export class VenueScene {
  private readonly backdrop: HTMLCanvasElement;
  private readonly floor: HTMLCanvasElement;
  private readonly props: Sprite;
  private readonly podium: Sprite;
  private readonly desk: Sprite;
  private readonly backdropMotion?: (ctx: CanvasRenderingContext2D, t: number) => void;
  private readonly body = new LayerBrush();
  private readonly glow = new LayerBrush();
  private readonly crowd = createLayer();
  private readonly crowdGlow = createLayer();
  private readonly crowdSprites = new Map<string, Sprite>();
  private crowdKey = "";
  private crowdVersion = 0;

  constructor(readonly venue: Venue) {
    const backdrop = new PixelSurface();
    const floor = new PixelSurface();
    venue.bakeSet(backdrop, floor);
    this.backdrop = backdrop.commit();
    this.floor = floor.commit();
    this.props = bake((body, glow) => {
      venue.bakeProps?.(body, glow);
      drawScreenFrame(body, glow, venue.screen);
    });
    this.podium = bake(venue.bakePodium);
    this.desk = bake(venue.bakeDesk);
    this.backdropMotion = venue.createBackdropMotion?.();
  }

  render(state: SceneState, t: number): SceneLayers {
    const { venue, body, glow } = this;
    body.begin();
    glow.begin();
    this.updateCrowd(state.applause, t);

    this.backdropMotion?.(body.ctx, t);
    // 물결 위에 얹히는 배·반사광은 화분과 전광판보다 뒤에 있다.
    venue.liveProps?.(body, glow, t);
    this.stamp(this.props);
    if (state.showcase) drawShowcaseWave(body, glow, venue.screen, t);
    else drawLiveWave(body, venue.screen, state.heat, t);
    drawHeatGauge(body, glow, venue.screen, state.heat);

    this.drawCast(state, t);
    if (state.rebuttal) drawArc(body, glow, state.rebuttal.from, state.rebuttal.to, t);
    venue.liveForeground?.(body, glow, t);
    if (state.hearts) {
      for (const heart of APPLAUSE_HEARTS) {
        const y = Math.round(252 - ((t * 28 + heart.offset) % 116));
        drawHeart(body, glow, Math.round(heart.x + Math.sin(t * 2.5) * 4), y, heart.color);
      }
    }
    glow.stamp(this.crowdGlow.canvas, 0, 0);

    return {
      venue,
      backdrop: this.backdrop,
      floor: this.floor,
      cast: body.ctx.canvas,
      glow: glow.ctx.canvas,
      glowVersion: glow.signature + this.crowdVersion,
      audience: this.crowd.canvas,
      audienceVersion: this.crowdVersion,
    };
  }

  private stamp(sprite: Sprite, x = 0, y = 0): void {
    this.body.stamp(sprite.body, x, y);
    this.glow.stamp(sprite.glow, x, y);
  }

  /** 발끝이 무대 앞쪽에 있을수록 나중에 그려 앞에 보이게 한다. */
  private drawCast(state: SceneState, t: number): void {
    const items = state.actors.map((actor, index) => ({
      depth: actor.held ? Number.POSITIVE_INFINITY : actor.at.y,
      draw: () => this.drawActor(actor, index, t),
    }));
    items.push({ depth: DESK.frontY - 0.5, draw: () => this.stamp(this.desk) });
    items.push({ depth: PODIUM.y + 0.5, draw: () => this.stamp(this.podium) });
    items.sort((a, b) => a.depth - b.depth);

    for (const { at, lift, mark } of state.actors) {
      if (mark.seated && at.y === mark.home.y && lift === 0) continue;
      const shrink = Math.min(6, lift * 0.4);
      this.body.fillEllipse(at.x, at.y + 1, 16 - shrink, 4 - shrink * 0.3, SHADOW, 170, true);
    }
    for (const item of items) item.draw();
  }

  private drawActor(actor: ActorView, index: number, t: number): void {
    const { mark, state, walking } = actor;
    const x = Math.round(actor.at.x);
    const y = Math.round(actor.at.y);
    const atHome = x === mark.home.x && y === mark.home.y;
    const seated = mark.seated && atHome && actor.lift === 0;
    const pose = poseAt(mark.variant, this.venue.id, state, seated, walking, t, index * 1.7);
    // 말하지 않을 때의 느린 숨쉬기. 배우마다 박자가 다르다.
    const breath = !walking && Math.sin(t * 1.9 + index * 2.1) > 0.55 ? 1 : 0;
    const top = y - 64 - Math.round(actor.lift) + breath;
    this.stamp(getActorSprite(pose), x - 32, top);
    drawEmote(this.body, this.glow, state, x + 13, top + (seated ? 6 : 0), t + index * 0.6);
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
    this.crowdVersion += 1;
    const { width, height } = this.crowd.canvas;
    this.crowd.clearRect(0, 0, width, height);
    this.crowdGlow.clearRect(0, 0, width, height);
    this.venue.audience.forEach((member, i) => {
      const sprite = this.crowdSprite(i, poses[i]);
      const x = member.x - AUDIENCE_ORIGIN.x;
      const y = member.y - AUDIENCE_ORIGIN.y;
      this.crowd.drawImage(sprite.body, x, y);
      this.crowdGlow.drawImage(sprite.glow, x, y);
    });
  }

  private crowdSprite(index: number, pose: AudiencePose): Sprite {
    const key = `${index}|${pose.lift}|${pose.hand}`;
    let sprite = this.crowdSprites.get(key);
    if (!sprite) {
      sprite = bakeAudienceSprite(this.venue.audience[index], pose);
      this.crowdSprites.set(key, sprite);
    }
    return sprite;
  }
}
