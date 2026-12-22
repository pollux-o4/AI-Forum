// 객석. 자세가 바뀐 때에만 한 장으로 다시 모아, 평소에는 그림 한 번만 겹친다.
import {
  AUDIENCE_ORIGIN,
  type AudiencePose,
  audiencePoseAt,
  bakeAudienceSprite,
} from "../cast/audience";
import { createLayer, LOGICAL_H, LOGICAL_W } from "../raster/surface";
import type { AudienceMember } from "./venue";

export class Crowd {
  private readonly layer = createLayer();
  private readonly sprites = new Map<string, HTMLCanvasElement>();
  private shown = "";

  constructor(private readonly members: readonly AudienceMember[]) {}

  draw(ctx: CanvasRenderingContext2D, applause: boolean, t: number): void {
    const poses = this.members.map(({ claps, variant }) =>
      audiencePoseAt(claps === "always" || (applause && claps === "on_applause"), variant, t),
    );
    const key = poses.map((pose) => `${pose.lift}${pose.hand}`).join();
    if (key !== this.shown) {
      this.shown = key;
      this.gather(poses);
    }
    ctx.drawImage(this.layer.canvas, 0, 0);
  }

  private gather(poses: readonly AudiencePose[]): void {
    this.layer.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
    this.members.forEach(({ x, y }, i) => {
      this.layer.drawImage(this.sprite(i, poses[i]), x - AUDIENCE_ORIGIN.x, y - AUDIENCE_ORIGIN.y);
    });
  }

  private sprite(index: number, pose: AudiencePose): HTMLCanvasElement {
    const key = `${index}|${pose.lift}|${pose.hand}`;
    let sprite = this.sprites.get(key);
    if (!sprite) {
      sprite = bakeAudienceSprite(this.members[index], pose);
      this.sprites.set(key, sprite);
    }
    return sprite;
  }
}
