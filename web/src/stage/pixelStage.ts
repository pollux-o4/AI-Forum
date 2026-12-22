// 디지털 트윈 무대의 공개 창구: 의정 상태를 받아 매 프레임 장면으로 옮긴다(TWIN-001, TWIN-002).
import type {
  ActorSelection,
  PerfTelemetry,
  SessionSnapshot,
  StageCommand,
  StageEvent,
  VenueTheme,
} from "../protocol/forum";
import { computeForumHeat } from "../protocol/heat";
import { ACTION_LABELS, STAGE_LABELS, shortName } from "../protocol/labels";
import { type DropIntent, PODIUM, type Point, type Positions } from "./cast/blocking";
import { deriveCharacterStates, SPEECH_ACT_EFFECTS } from "./cast/reactions";
import { Troupe } from "./cast/troupe";
import { StageOverlay } from "./overlay";
import { LOGICAL_W } from "./raster/surface";
import { Compositor } from "./render/compositor";
import { ParticleField } from "./render/particles";
import { FramePerfMonitor } from "./render/perfMonitor";
import { VENUES } from "./venues";
import { VenueScene } from "./venues/scene";

interface StageOptions {
  onSelect(selection: ActorSelection): void;
  onCommand(command: StageCommand): void;
  onPlacementChange(sessionId: string, placement: Positions): void;
  loadPlacement(sessionId: string): Positions;
}

export interface StageHandle {
  show(snapshot: SessionSnapshot): void;
  /** 지난 발언을 다시 본다. null이면 실시간으로 돌아온다. */
  review(event: StageEvent | null): void;
  setVenue(venue: VenueTheme): void;
  cheer(): void;
  resetPlacement(): void;
  destroy(): void;
}

const LIVE_SCALE = 2;
const TELEMETRY_INTERVAL_MS = 500;
const MAX_STEP_S = 0.05;
/** 움직임을 줄이도록 설정한 사용자에게 보여 줄 고정 시각. */
const STILL_TIME = 1.6;
const STILL_REFRESH_MS = 500;

const scenes = new Map<VenueTheme, VenueScene>();
export function sceneFor(venue: VenueTheme): VenueScene {
  let scene = scenes.get(venue);
  if (!scene) {
    scene = new VenueScene(VENUES[venue]);
    scenes.set(venue, scene);
  }
  return scene;
}

/** 남은 시간을 세는 효과 타이머. */
class Countdown {
  private left = 0;
  start(seconds: number): void {
    this.left = seconds;
  }
  step(dt: number): void {
    this.left = Math.max(0, this.left - dt);
  }
  get active(): boolean {
    return this.left > 0;
  }
}

class PixelStage implements StageHandle {
  private readonly still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private readonly compositor = new Compositor(LIVE_SCALE);
  private readonly particles = new ParticleField();
  private readonly monitor = new FramePerfMonitor();
  private readonly troupe = new Troupe(this.still);
  private readonly overlay: StageOverlay;
  private readonly visibility: IntersectionObserver;
  private readonly size: ResizeObserver;
  private readonly applause = new Countdown();
  private readonly hearts = new Countdown();
  private readonly sparks = new Countdown();

  private snapshot: SessionSnapshot | null = null;
  private live: StageEvent | null = null;
  private replay: StageEvent | null = null;
  private venue: VenueTheme = "hd2d_hall";
  private heat = 0;
  private excitement = 0;
  private spotlight: Point = PODIUM;
  private time = 0;
  private lastFrameAt = 0;
  private lastTelemetryAt = 0;
  private lastDrawAt = 0;
  private raf = 0;
  private dirty = true;

  constructor(
    host: HTMLElement,
    private readonly options: StageOptions,
  ) {
    host.append(this.compositor.canvas);
    this.compositor.canvas.setAttribute("aria-hidden", "true");
    this.overlay = new StageOverlay(host, {
      positionOf: (id) => this.troupe.positionOf(id),
      onSelect: (id) => this.select(id),
      onHold: (id, at) => {
        this.troupe.hold(id, at);
        this.showIntent();
      },
      onDrop: () => this.drop(),
      onCancel: () => {
        this.troupe.release();
        this.showIntent();
      },
      onHome: (id) => {
        this.troupe.release();
        this.troupe.sendHome(id);
        this.showIntent();
        this.savePlacement();
        this.overlay.announce("원래 자리로 돌아갑니다.");
      },
    });
    this.visibility = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) this.resume();
      else this.pause();
    });
    this.visibility.observe(host);
    this.size = new ResizeObserver(([entry]) => {
      if (this.compositor.fit(entry.contentRect.width * devicePixelRatio)) this.dirty = true;
    });
    this.size.observe(host);
  }

  show(snapshot: SessionSnapshot): void {
    const { session } = snapshot;
    const events = snapshot.stage_events ?? [];
    const latest = events[events.length - 1] ?? null;
    const isNewSession = session.id !== this.snapshot?.session.id;
    this.snapshot = snapshot;
    if (isNewSession) {
      this.live = latest;
      this.replay = null;
      this.excitement = 0;
      for (const timer of [this.applause, this.hearts, this.sparks]) timer.start(0);
      this.particles.clear();
      this.overlay.showIntent(null);
      this.troupe.recast(session.participants, this.options.loadPlacement(session.id));
      this.heat = computeForumHeat(events);
    } else {
      this.troupe.update(session.participants);
      if (latest && latest.id !== this.live?.id) {
        this.live = latest;
        this.react(latest);
      }
    }
    this.overlay.setCast(this.troupe.marks);
    this.dirty = true;
  }

  review(event: StageEvent | null): void {
    this.replay = event;
    this.dirty = true;
  }

  setVenue(venue: VenueTheme): void {
    this.venue = venue;
    this.dirty = true;
  }

  cheer(): void {
    this.applause.start(1.4);
    this.hearts.start(2.4);
    this.excitement = Math.min(30, this.excitement + 5);
    if (!this.still) this.particles.emit("heart", { x: LOGICAL_W / 2, y: 194 }, [244, 63, 94]);
    this.dirty = true;
  }

  resetPlacement(): void {
    this.troupe.sendAllHome();
    this.savePlacement();
    this.dirty = true;
  }

  destroy(): void {
    this.pause();
    this.visibility.disconnect();
    this.size.disconnect();
    this.overlay.destroy();
    this.compositor.canvas.remove();
  }

  private get shownEvent(): StageEvent | null {
    return this.replay ?? this.live;
  }

  private react(event: StageEvent): void {
    const fx = SPEECH_ACT_EFFECTS[event.speech_act];
    this.excitement = Math.max(-10, Math.min(30, this.excitement + fx.heatBoost));
    if (event.speech_act === "synthesis" || event.speech_act === "answer") this.applause.start(1.8);
    if (event.speech_act === "rebuttal") this.sparks.start(2.6);
    this.troupe.spoke(event.speaker_id);
    this.troupe.hop(event.speaker_id);
    const at = this.troupe.positionOf(event.speaker_id);
    if (!at || this.still) return;
    const chest = { x: at.x, y: at.y - 34 };
    if (fx.kind === "ring") this.particles.emit("ring", chest, fx.color);
    else if (fx.kind !== "none") this.particles.emit("burst", chest, fx.color);
  }

  private select(id: string): void {
    const actor = this.actorViews().find((view) => view.mark.participant.id === id);
    if (!actor) return;
    this.troupe.hop(id);
    const event = this.shownEvent;
    this.options.onSelect({
      participant: actor.mark.participant,
      actionState: actor.state,
      innerThought: event?.speaker_id === id ? event.inner_thought : undefined,
      side: actor.at.x < LOGICAL_W / 2 ? "right" : "left",
    });
  }

  private drop(): void {
    const result = this.troupe.drop();
    this.showIntent();
    if (!result) return;
    const { id, intent } = result;
    this.overlay.announce(this.describe(intent, true));
    if (intent.kind === "give_floor") this.options.onCommand({ kind: "give_floor", actorId: id });
    else if (intent.kind === "rebut") {
      this.options.onCommand({ kind: "rebut", actorId: id, opponentId: intent.opponentId });
    } else this.savePlacement();
  }

  private savePlacement(): void {
    if (this.snapshot) {
      this.options.onPlacementChange(this.snapshot.session.id, this.troupe.placed);
    }
  }

  private describe(intent: DropIntent, done = false): string {
    switch (intent.kind) {
      case "give_floor":
        return done ? "발언권을 주었습니다." : "놓으면 발언권을 줍니다";
      case "rebut": {
        const rival = this.snapshot?.session.participants.find((p) => p.id === intent.opponentId);
        const name = shortName(rival?.name ?? "상대");
        return done ? `${name}에게 반론을 요청했습니다.` : `놓으면 ${name}에게 반론합니다`;
      }
      case "go_home":
        return done ? "원래 자리로 돌아갑니다." : "놓으면 제자리로 돌아갑니다";
      case "stand":
        return done ? "자리를 옮겼습니다." : "놓으면 여기에 섭니다";
    }
  }

  private showIntent(): void {
    const id = this.troupe.heldId;
    const at = id ? this.troupe.targetOf(id) : null;
    if (id && at) {
      const intent = this.troupe.intentAt(id, at);
      this.overlay.showIntent({ id, at, intent, label: this.describe(intent) });
    } else {
      this.overlay.showIntent(null);
    }
    this.dirty = true;
  }

  private actorViews() {
    return this.troupe.views(deriveCharacterStates(this.snapshot, this.shownEvent));
  }

  private resume(): void {
    if (this.raf) return;
    this.lastFrameAt = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  private pause(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private readonly tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    const delta = this.lastFrameAt ? now - this.lastFrameAt : 0;
    this.lastFrameAt = now;
    if (delta > 0 && delta < 500) this.monitor.recordFrame(delta);
    if (now - this.lastTelemetryAt >= TELEMETRY_INTERVAL_MS) {
      this.lastTelemetryAt = now;
      const target = window as { __AIFORUM_PERF__?: PerfTelemetry };
      target.__AIFORUM_PERF__ = this.monitor.getTelemetry();
    }
    const dt = Math.min(MAX_STEP_S, delta / 1000);
    const wasActive = this.applause.active || this.hearts.active || this.sparks.active;
    this.advance(dt);
    const fresh = now - this.lastDrawAt < STILL_REFRESH_MS;
    if (this.still && !this.dirty && !wasActive && fresh) return;
    this.dirty = false;
    this.lastDrawAt = now;
    this.draw();
  };

  private advance(dt: number): void {
    this.time += dt;
    for (const timer of [this.applause, this.hearts, this.sparks]) timer.step(dt);
    this.excitement *= Math.exp(-dt * 0.12);
    const ease = this.still ? 1 : Math.min(1, dt * 3);
    const goal = computeForumHeat(this.snapshot?.stage_events ?? []) + this.excitement;
    this.heat += (goal - this.heat) * ease;
    this.troupe.step(dt);
    this.particles.step(dt);
    const speaker = this.troupe.positionOf(this.shownEvent?.speaker_id ?? "") ?? PODIUM;
    const follow = this.still ? 1 : Math.min(1, dt * 4.5);
    this.spotlight = {
      x: this.spotlight.x + (speaker.x - this.spotlight.x) * follow,
      y: this.spotlight.y + (speaker.y - this.spotlight.y) * follow,
    };
  }

  private draw(): void {
    const t = this.still ? STILL_TIME : this.time;
    const actors = this.actorViews();
    const event = this.shownEvent;
    this.compositor.composite(
      sceneFor(this.venue),
      {
        actors,
        heat: Math.max(0.04, Math.min(1, this.heat / 100)),
        applause: this.applause.active,
        hearts: this.hearts.active,
        rebuttal: this.rebuttalArc(event),
        spotlight: this.spotlight,
        showcase: false,
      },
      t,
      this.monitor.tier,
      this.particles,
    );

    for (const { mark, at, state, lift } of actors) {
      const point = { x: at.x, y: at.y - lift };
      this.overlay.place(mark.participant.id, point, ACTION_LABELS[state], state === "speaking");
    }
    const stage = event?.stage ?? this.snapshot?.session.current_stage ?? "keynote";
    this.overlay.setScreen(
      VENUES[this.venue].screen,
      this.replay ? `다시 보기 · ${STAGE_LABELS[stage]}` : STAGE_LABELS[stage],
      event?.summary ?? this.snapshot?.session.topic ?? "",
    );
  }

  private rebuttalArc(event: StageEvent | null): { from: Point; to: Point } | null {
    if (event?.speech_act !== "rebuttal" || !(this.sparks.active || this.replay)) return null;
    const from = this.troupe.positionOf(event.speaker_id);
    const to = this.troupe.positionOf(event.target_id ?? "");
    if (!from || !to) return null;
    return { from: { x: from.x, y: from.y - 34 }, to: { x: to.x, y: to.y - 34 } };
  }
}

export function mountPixelStage(host: HTMLElement, options: StageOptions): StageHandle {
  return new PixelStage(host, options);
}
