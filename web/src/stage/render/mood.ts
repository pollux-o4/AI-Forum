// 무대의 분위기: 토론 열기와 잠깐 이어지는 박수·하트·불꽃. 그리기와 DOM을 모른다.
import type { StageEvent } from "../../protocol/forum";
import { computeForumHeat } from "../../protocol/heat";
import type { Point } from "../cast/blocking";
import { SPEECH_ACT_EFFECTS } from "../cast/reactions";
import { clamp, LOGICAL_W } from "../raster/surface";
import { ParticleField } from "./particles";

type Effect = "applause" | "hearts" | "sparks";

const EXCITEMENT = { min: -10, max: 30, cheer: 5, fade: 0.12 } as const;

export class StageMood {
  readonly particles = new ParticleField();
  /** 효과마다 남은 시간(초). */
  private readonly left: Record<Effect, number> = { applause: 0, hearts: 0, sparks: 0 };
  private settled = computeForumHeat([]);
  private shown = 0;
  private excitement = 0;

  constructor(private readonly still: boolean) {}

  /** 0..1. 시작 전에도 막대가 비어 보이지 않게 조금 채운다. */
  get heat(): number {
    return clamp(this.shown / 100, 0.04, 1);
  }

  get busy(): boolean {
    return this.left.applause > 0 || this.left.hearts > 0 || this.left.sparks > 0;
  }

  has(effect: Effect): boolean {
    return this.left[effect] > 0;
  }

  /** 새 포럼으로 바뀌면 남은 효과를 모두 거둔다. */
  reset(events: readonly StageEvent[]): void {
    Object.assign(this.left, { applause: 0, hearts: 0, sparks: 0 });
    this.particles.clear();
    this.excitement = 0;
    this.follow(events);
    this.shown = this.settled;
  }

  follow(events: readonly StageEvent[]): void {
    this.settled = computeForumHeat(events);
  }

  cheer(): void {
    this.left.applause = 1.4;
    this.left.hearts = 2.4;
    this.excite(EXCITEMENT.cheer);
    if (!this.still) this.particles.emit("heart", { x: LOGICAL_W / 2, y: 194 }, [244, 63, 94]);
  }

  /** 새 발언에 반응한다. chest는 발언자의 가슴 높이. */
  react({ speech_act }: StageEvent, chest: Point | null): void {
    const fx = SPEECH_ACT_EFFECTS[speech_act];
    this.excite(fx.heatBoost);
    if (speech_act === "synthesis" || speech_act === "answer") this.left.applause = 1.8;
    if (speech_act === "rebuttal") this.left.sparks = 2.6;
    if (!chest || this.still || fx.kind === "none") return;
    this.particles.emit(fx.kind === "ring" ? "ring" : "burst", chest, fx.color);
  }

  step(dt: number): void {
    for (const effect of Object.keys(this.left) as Effect[]) {
      this.left[effect] = Math.max(0, this.left[effect] - dt);
    }
    this.excitement *= Math.exp(-dt * EXCITEMENT.fade);
    const ease = this.still ? 1 : Math.min(1, dt * 3);
    this.shown += (this.settled + this.excitement - this.shown) * ease;
    this.particles.step(dt);
  }

  private excite(amount: number): void {
    this.excitement = clamp(this.excitement + amount, EXCITEMENT.min, EXCITEMENT.max);
  }
}
