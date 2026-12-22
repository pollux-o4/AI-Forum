// 출연진의 움직임(TWIN-002): 누가 어디에 서 있고 어디로 걸어가는지. 그리기와 DOM을 모른다.
import type { CharacterActionState, Participant } from "../../protocol/forum";
import type { ActorView } from "../venues/castPainter";
import {
  assignMarks,
  clampToFloor,
  type DropIntent,
  type Mark,
  PODIUM,
  type Point,
  type Positions,
  resolveDrop,
  stepToward,
} from "./blocking";

interface Actor {
  mark: Mark;
  at: Point;
  hop: number;
  lift: number;
}

/** 의정 명령을 받고 발언하러 나온 상태. */
interface Call {
  actorId: string;
  at: Point;
  /** 응답이 없을 때 자리로 돌아가기까지 남은 시간(초). 발언이 시작되면 무한대. */
  patience: number;
}

const HOP_SECONDS = 0.28;
const HOP_HEIGHT = 8;
const HELD_LIFT = 9;
const CALL_PATIENCE = 6;
const BESIDE_PODIUM: Point = { x: PODIUM.x + 38, y: PODIUM.y + 6 };
const FACE_OFF = { x: 36, y: 204 } as const;

export class Troupe {
  private actors = new Map<string, Actor>();
  private held: { id: string; at: Point } | null = null;
  private call: Call | null = null;
  private placement: Record<string, Point> = {};

  constructor(private readonly instant = false) {}

  get marks(): Mark[] {
    return [...this.actors.values()].map((actor) => actor.mark);
  }

  get heldId(): string | null {
    return this.held?.id ?? null;
  }

  get placed(): Positions {
    return this.placement;
  }

  /** 세션이 바뀌면 동선을 모두 버리고 새 배역으로 시작한다. */
  recast(participants: readonly Participant[], placement: Positions): void {
    this.actors.clear();
    this.held = null;
    this.call = null;
    this.placement = { ...placement };
    this.update(participants);
  }

  /** 같은 세션 안에서 배역만 맞춘다. 이미 서 있던 배우는 자리를 옮기지 않는다. */
  update(participants: readonly Participant[]): void {
    const next = new Map<string, Actor>();
    for (const mark of assignMarks(participants)) {
      const { id } = mark.participant;
      const known = this.actors.get(id);
      next.set(id, {
        mark,
        at: known?.at ?? this.placement[id] ?? mark.home,
        hop: known?.hop ?? 0,
        lift: known?.lift ?? 0,
      });
    }
    this.actors = next;
    if (this.held && !next.has(this.held.id)) this.held = null;
    if (this.call && !next.has(this.call.actorId)) this.call = null;
  }

  positionOf(id: string): Point | null {
    return this.actors.get(id)?.at ?? null;
  }

  /** 배우가 지금 있어야 할 곳. */
  targetOf(id: string): Point | null {
    const actor = this.actors.get(id);
    if (!actor) return null;
    if (this.held?.id === id) return this.held.at;
    if (this.call?.actorId === id) return this.call.at;
    return this.placement[id] ?? actor.mark.home;
  }

  hop(id: string): void {
    const actor = this.actors.get(id);
    if (actor) actor.hop = HOP_SECONDS;
  }

  hold(id: string, at: Point): void {
    const actor = this.actors.get(id);
    if (!actor) return;
    this.held = { id, at: clampToFloor(at) };
    actor.at = this.held.at;
  }

  intentAt(id: string, at: Point): DropIntent {
    return resolveDrop(this.marks, this.targets(), id, at);
  }

  release(): void {
    this.held = null;
  }

  /** 들고 있던 배우를 내려놓고, 그 위치가 뜻하는 바를 돌려준다. */
  drop(): { id: string; intent: DropIntent } | null {
    if (!this.held) return null;
    const { id, at } = this.held;
    this.held = null;
    const intent = this.intentAt(id, at);
    if (this.call?.actorId === id) this.call = null;
    if (intent.kind === "go_home") this.sendHome(id);
    if (intent.kind === "stand") this.placement[id] = intent.at;
    if (intent.kind === "give_floor") this.summon(id, BESIDE_PODIUM);
    if (intent.kind === "rebut") {
      const rival = this.targetOf(intent.opponentId) ?? PODIUM;
      const side = at.x < rival.x ? -1 : 1;
      this.summon(id, clampToFloor({ x: rival.x + side * FACE_OFF.x, y: FACE_OFF.y }));
    }
    return { id, intent };
  }

  sendHome(id: string): void {
    delete this.placement[id];
    if (this.call?.actorId === id) this.call = null;
  }

  sendAllHome(): void {
    this.placement = {};
    this.call = null;
  }

  /** 새 발언이 시작됐다. 불려 나온 배우가 말하면 머물고, 다른 사람이 말하면 자리로 돌아간다. */
  spoke(speakerId: string): void {
    if (!this.call) return;
    if (this.call.actorId === speakerId) this.call.patience = Number.POSITIVE_INFINITY;
    else this.call = null;
  }

  step(dt: number): void {
    if (this.call) {
      this.call.patience -= dt;
      if (this.call.patience <= 0) this.call = null;
    }
    for (const [id, actor] of this.actors) {
      const target = this.targetOf(id) ?? actor.at;
      actor.at = this.instant ? target : stepToward(actor.at, target, dt);
      actor.hop = this.instant ? 0 : Math.max(0, actor.hop - dt);
      const goal = this.held?.id === id ? HELD_LIFT : 0;
      actor.lift += (goal - actor.lift) * (this.instant ? 1 : Math.min(1, dt * 18));
      if (Math.abs(goal - actor.lift) < 0.2) actor.lift = goal;
    }
  }

  views(states: Readonly<Record<string, CharacterActionState>>): ActorView[] {
    return [...this.actors].map(([id, actor]) => {
      const target = this.targetOf(id) ?? actor.at;
      return {
        mark: actor.mark,
        at: actor.at,
        state: states[id] ?? "listening",
        held: this.held?.id === id,
        walking: this.held?.id !== id && (target.x !== actor.at.x || target.y !== actor.at.y),
        lift: actor.lift + Math.sin((actor.hop / HOP_SECONDS) * Math.PI) * HOP_HEIGHT,
      };
    });
  }

  private summon(actorId: string, at: Point): void {
    this.call = { actorId, at, patience: CALL_PATIENCE };
  }

  private targets(): Positions {
    const out: Record<string, Point> = {};
    for (const id of this.actors.keys()) {
      const at = this.targetOf(id);
      if (at) out[id] = at;
    }
    return out;
  }
}
