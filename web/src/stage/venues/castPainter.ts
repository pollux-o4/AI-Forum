// 무대 위 연사들. 발끝이 앞쪽에 있을수록 나중에 그려 앞에 보이게 한다.
import type { CharacterActionState, VenueTheme } from "../../protocol/forum";
import { DESK, type Mark, PODIUM, type Point } from "../cast/blocking";
import { FIGURE } from "../cast/figure";
import { getActorSprite, poseAt } from "../cast/sprites";
import type { Rig } from "../raster/light";
import { hash2, type LayerBrush, type RGB } from "../raster/surface";
import { drawLayer, type Layer } from "../render/layer";
import { drawEmote } from "./emotes";

export interface ActorView {
  mark: Mark;
  at: Point;
  state: CharacterActionState;
  walking: boolean;
  held: boolean;
  /** 바닥에서 떠 있는 높이(끌기·뛰어오르기). */
  lift: number;
}

const SHADOW: RGB = [10, 6, 14];
const ARC_SEGMENTS = 10;

export class CastPainter {
  constructor(
    private readonly venue: VenueTheme,
    private readonly rig: Rig,
    private readonly desk: Layer,
    private readonly podium: Layer,
  ) {}

  draw(brush: LayerBrush, actors: readonly ActorView[], t: number): void {
    const items = actors.map((actor, index) => ({
      depth: actor.held ? Number.POSITIVE_INFINITY : actor.at.y,
      draw: () => this.drawActor(brush, actor, index, t),
    }));
    items.push({ depth: DESK.frontY - 0.5, draw: () => drawLayer(brush.ctx, this.desk) });
    items.push({ depth: PODIUM.y + 0.5, draw: () => drawLayer(brush.ctx, this.podium) });
    items.sort((a, b) => a.depth - b.depth);

    this.drawShadows(brush, actors);
    for (const item of items) item.draw();
  }

  private drawShadows(brush: LayerBrush, actors: readonly ActorView[]): void {
    brush.fillEllipse(DESK.x + DESK.w / 2 + 5, 194, 97, 3, SHADOW, 110);
    brush.fillEllipse(PODIUM.x + 5, 195, 21, 3, SHADOW, 110);
    for (const { at, lift, mark } of actors) {
      if (mark.seated && at.y === mark.home.y && lift === 0) continue;
      const shrink = Math.min(5, lift * 0.4);
      brush.fillEllipse(at.x + 3, at.y + 1, 13 - shrink, 2.6 - shrink * 0.2, SHADOW, 120);
    }
  }

  private drawActor(brush: LayerBrush, actor: ActorView, index: number, t: number): void {
    const { mark, state, walking } = actor;
    const x = Math.round(actor.at.x);
    const y = Math.round(actor.at.y);
    const atHome = x === mark.home.x && y === mark.home.y;
    const seated = mark.seated && atHome && actor.lift === 0;
    const pose = poseAt(mark.variant, this.venue, state, seated, walking, t, index * 1.7);
    // 말하지 않을 때의 느린 숨쉬기. 배우마다 박자가 다르다.
    const breath = !walking && Math.sin(t * 1.9 + index * 2.1) > 0.55 ? 1 : 0;
    const top = y - FIGURE.footY - Math.round(actor.lift) + breath;
    drawLayer(brush.ctx, getActorSprite(pose, this.rig), x - FIGURE.footX, top);
    drawEmote(brush, state, x + 13, top + (seated ? 7 : 5), t + index * 0.6);
  }
}

/** 반론할 때 두 사람 사이에 튀는 불꽃. */
export function drawArc(brush: LayerBrush, from: Point, to: Point, t: number): void {
  let px = from.x;
  let py = from.y;
  for (let i = 1; i <= ARC_SEGMENTS; i += 1) {
    const f = i / ARC_SEGMENTS;
    const jitter = i === ARC_SEGMENTS ? 0 : (hash2(i, Math.floor(t * 14), 808) - 0.5) * 10;
    const nx = Math.round(from.x + (to.x - from.x) * f);
    const ny = Math.round(from.y + (to.y - from.y) * f - Math.sin(f * Math.PI) * 18 + jitter);
    brush.drawLine(px, py + 1, nx, ny + 1, [226, 58, 74]);
    brush.drawLine(px, py - 1, nx, ny - 1, [255, 150, 82], 170);
    brush.drawLine(px, py, nx, ny, [255, 244, 200]);
    px = nx;
    py = ny;
  }
}
