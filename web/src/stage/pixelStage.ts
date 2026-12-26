// 디지털 트윈 무대의 공개 창구: 의정 상태를 받아 매 프레임 장면으로 옮긴다(TWIN-001, TWIN-002).
import type {
  ActorSelection,
  CharacterActionState,
  SessionSnapshot,
  StageCommand,
  StageEvent,
  VenueTheme,
} from "../protocol/forum";
import { ACTION_LABELS, shortName } from "../protocol/labels";
import { STAGE_LABELS } from "../protocol/stages";
import { PODIUM, type Point, type Positions } from "./cast/blocking";
import { describeIntent } from "./cast/intentCopy";
import { deriveCharacterStates } from "./cast/reactions";
import { Troupe } from "./cast/troupe";
import { StageOverlay } from "./overlay";
import { LOGICAL_W } from "./raster/surface";
import { Compositor } from "./render/compositor";
import { FrameLoop } from "./render/frameLoop";
import { StageMood } from "./render/mood";
import type { VenueScene } from "./venues/scene";
import { prepareScene, readyScene } from "./venues/sceneStore";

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
  /** 어느 장소인지 아직 모르면 null. 엉뚱한 장소를 굽거나 비추지 않는다. */
  setVenue(venue: VenueTheme | null): void;
  cheer(): void;
  resetPlacement(): void;
  destroy(): void;
}

const LIVE_SCALE = 2;
/** 움직임을 줄이도록 설정한 사용자에게 보여 줄 고정 시각. */
const STILL_TIME = 1.6;
const chestOf = (at: Point): Point => ({ x: at.x, y: at.y - 34 });

class PixelStage implements StageHandle {
  private readonly still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private readonly compositor = new Compositor(LIVE_SCALE);
  private readonly mood = new StageMood(this.still);
  private readonly troupe = new Troupe(this.still);
  private readonly overlay: StageOverlay;
  private readonly loop: FrameLoop;
  private readonly size: ResizeObserver;

  private snapshot: SessionSnapshot | null = null;
  private live: StageEvent | null = null;
  private replay: StageEvent | null = null;
  private venue: VenueTheme | null = null;
  /** 지금 비추는 장면. 새 장소가 준비될 때까지 이전 장소를 그대로 보여 준다. */
  private scene: VenueScene | null = null;
  private states: Readonly<Record<string, CharacterActionState>> = {};
  private spotlight: Point = PODIUM;
  private time = 0;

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
        this.overlay.announce(describeIntent({ kind: "go_home" }, this.nameOf, true));
      },
    });
    this.loop = new FrameLoop(host, this.still, {
      advance: (dt) => this.advance(dt),
      draw: () => this.draw(),
      isBusy: () => this.mood.busy,
    });
    this.size = new ResizeObserver(([entry]) => {
      if (this.compositor.fit(entry.contentRect.width * devicePixelRatio)) this.loop.invalidate();
    });
    this.size.observe(host);
  }

  show(snapshot: SessionSnapshot): void {
    const { session } = snapshot;
    const events = snapshot.stage_events ?? [];
    const latest = events.at(-1) ?? null;
    const isNewSession = session.id !== this.snapshot?.session.id;
    this.snapshot = snapshot;
    if (isNewSession) {
      this.live = latest;
      this.replay = null;
      this.mood.reset(events);
      this.overlay.showIntent(null);
      this.troupe.recast(session.participants, this.options.loadPlacement(session.id));
    } else {
      this.mood.follow(events);
      this.troupe.update(session.participants);
      if (latest && latest.id !== this.live?.id) {
        this.live = latest;
        this.react(latest);
      }
    }
    this.overlay.setCast(this.troupe.marks);
    this.refresh();
  }

  review(event: StageEvent | null): void {
    this.replay = event;
    this.refresh();
  }

  setVenue(venue: VenueTheme | null): void {
    this.venue = venue;
    if (venue) void prepareScene(venue).then(() => this.loop.invalidate());
  }

  cheer(): void {
    this.mood.cheer();
    this.loop.invalidate();
  }

  resetPlacement(): void {
    this.troupe.sendAllHome();
    this.savePlacement();
    this.loop.invalidate();
  }

  destroy(): void {
    this.loop.destroy();
    this.size.disconnect();
    this.overlay.destroy();
    this.compositor.canvas.remove();
  }

  private get shownEvent(): StageEvent | null {
    return this.replay ?? this.live;
  }

  private readonly nameOf = (id: string): string =>
    shortName(this.snapshot?.session.participants.find((p) => p.id === id)?.name ?? "상대");

  /** 연사의 상태는 의정이 바뀔 때만 다시 정한다. */
  private refresh(): void {
    this.states = deriveCharacterStates(this.snapshot, this.shownEvent);
    this.loop.invalidate();
  }

  private react(event: StageEvent): void {
    const at = this.troupe.positionOf(event.speaker_id);
    this.mood.react(event, at && chestOf(at));
    this.troupe.spoke(event.speaker_id);
    this.troupe.hop(event.speaker_id);
  }

  private select(id: string): void {
    const actor = this.troupe.views(this.states).find((view) => view.mark.participant.id === id);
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
    this.overlay.announce(describeIntent(intent, this.nameOf, true));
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

  private showIntent(): void {
    const id = this.troupe.heldId;
    const at = id ? this.troupe.targetOf(id) : null;
    if (id && at) {
      const intent = this.troupe.intentAt(id, at);
      this.overlay.showIntent({ id, at, intent, label: describeIntent(intent, this.nameOf) });
    } else {
      this.overlay.showIntent(null);
    }
    this.loop.invalidate();
  }

  private advance(dt: number): void {
    this.time += dt;
    this.mood.step(dt);
    this.troupe.step(dt);
    const speaker = this.troupe.positionOf(this.shownEvent?.speaker_id ?? "") ?? PODIUM;
    const follow = this.still ? 1 : Math.min(1, dt * 4.5);
    this.spotlight = {
      x: this.spotlight.x + (speaker.x - this.spotlight.x) * follow,
      y: this.spotlight.y + (speaker.y - this.spotlight.y) * follow,
    };
  }

  private draw(): void {
    this.scene = (this.venue && readyScene(this.venue)) ?? this.scene;
    const { scene, mood } = this;
    if (!scene) return;
    const actors = this.troupe.views(this.states);
    const event = this.shownEvent;
    this.compositor.composite(
      scene,
      {
        actors,
        heat: mood.heat,
        applause: mood.has("applause"),
        hearts: mood.has("hearts"),
        rebuttal: this.rebuttalArc(event),
        spotlight: this.spotlight,
        showcase: false,
      },
      this.still ? STILL_TIME : this.time,
      // 프레임 간격이 달라져도 정지 장면의 조명과 장식은 그대로 유지한다.
      this.still ? "full" : this.loop.tier,
      mood.particles,
    );

    for (const { mark, at, state, lift } of actors) {
      this.overlay.place(
        mark.participant.id,
        at.x,
        at.y - lift,
        ACTION_LABELS[state],
        state === "speaking",
      );
    }
    const stage = event?.stage ?? this.snapshot?.session.current_stage ?? "keynote";
    this.overlay.setScreen(
      scene.venue.screen,
      this.replay ? `다시 보기 · ${STAGE_LABELS[stage]}` : STAGE_LABELS[stage],
      event?.summary ?? this.snapshot?.session.topic ?? "",
    );
  }

  private rebuttalArc(event: StageEvent | null): { from: Point; to: Point } | null {
    if (event?.speech_act !== "rebuttal" || !(this.mood.has("sparks") || this.replay)) return null;
    const from = this.troupe.positionOf(event.speaker_id);
    const to = this.troupe.positionOf(event.target_id ?? "");
    return from && to ? { from: chestOf(from), to: chestOf(to) } : null;
  }
}

export function mountPixelStage(host: HTMLElement, options: StageOptions): StageHandle {
  return new PixelStage(host, options);
}
