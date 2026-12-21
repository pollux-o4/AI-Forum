import { Application, CanvasSource, Container, Graphics, Sprite, Text, Texture } from "pixi.js";
import type {
  CharacterActionState,
  ForumStage,
  Participant,
  PerfTelemetry,
  SessionSnapshot,
  StageCharacterSelection,
  StageEvent,
  VenueTheme,
} from "../protocol/forum";
import { Hd2dCompositor } from "./hd2dCompositor";
import { FramePerfMonitor } from "./perfMonitor";
import { LOGICAL_H, LOGICAL_W } from "./pixelCore";
import { deriveCharacterStates, mapSpeechActEffect } from "./pixelSprites";
import {
  computeVenueAnchors,
  createVenueRenderer,
  makeShowcaseParticipants,
  type VenueAnchorSpec,
  type VenueRenderer,
} from "./venueThemes";

interface StageOptions {
  onCharacterSelect?: (selection: StageCharacterSelection) => void;
  initialSnapshot?: SessionSnapshot | null;
}

export interface StageHandle {
  syncSnapshot(snapshot: SessionSnapshot): void;
  applyEvent(event: StageEvent): void;
  setVenue(venue: VenueTheme): void;
  triggerUpvoteFx(): void;
  highlightBookmark(event: StageEvent | null): void;
  getPerfTelemetry(): PerfTelemetry;
  destroy(): void;
}

interface HitNode {
  participant: Participant;
  container: Container;
  hitAreaBox: Graphics;
  label: Text;
  anchorX: number;
  anchorY: number;
  screenX: number;
  screenY: number;
  actionState: CharacterActionState;
}

interface Particle {
  graphic: Graphics;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

interface WindowWithPerf {
  __AIFORUM_PERF__?: PerfTelemetry;
}

const STAGE_LABELS: Record<ForumStage, string> = {
  keynote: "개회 · 기조연설",
  presentation: "발표",
  panel: "패널 토의",
  qa: "청중 질의응답",
};

const TELEMETRY_PUBLISH_INTERVAL_MS = 500;
const BASE_HEAT = 28;
const LIVE_SCALE = 2; // 960x540 crisp 2x integer pixel density

const previewCache = new Map<VenueTheme, string>();

/**
 * Generates and caches a 16:9 pure-code HD-2D venue preview data URL directly
 * from the real stage renderer (zero AI-generated or static PNG assets).
 */
export function renderVenuePreviewDataUrl(venue: VenueTheme): string {
  if (typeof document === "undefined") {
    return "";
  }
  const existing = previewCache.get(venue);
  if (existing) {
    return existing;
  }

  try {
    const renderer = createVenueRenderer(venue);
    const compositor = new Hd2dCompositor(LOGICAL_W * 2, LOGICAL_H * 2);
    const showcase = makeShowcaseParticipants();
    const states: Record<string, CharacterActionState> = {
      "preview-keynote": "speaking",
      "preview-mod": "noting",
      "preview-founder": "listening",
      "preview-cto": "thinking",
      "preview-guest": venue === "cyber_neon" ? "rebuttal_ready" : "speaking",
    };
    const frame = renderer.render(
      {
        participants: showcase,
        characterStates: states,
        heatPct: venue === "cyber_neon" ? 0.86 : venue === "twilight_studio" ? 0.72 : 0.65,
        rebuttalActive: true,
        audienceClapping: venue === "twilight_studio",
        upvoteBurst: venue === "twilight_studio",
        isPreview: true,
      },
      1.6,
    );
    compositor.composite(frame.scene, 1.6, "full");
    const url = compositor.canvas.toDataURL("image/png");
    previewCache.set(venue, url);
    return url;
  } catch {
    return "";
  }
}

function shortParticipantName(raw: string): string {
  return raw.split(/\s*\(/)[0].trim() || raw;
}

/**
 * Mounts an isolated PixiJS v8 HD-2D / Hi-Bit pure-code pixel stage inside the given container.
 * Safe against React StrictMode double-mount and Vite HMR reloads.
 */
export function mountPixelStage(container: HTMLElement, options?: StageOptions): StageHandle {
  let destroyed = false;
  let initialized = false;
  const app = new Application();
  const perfMonitor = new FramePerfMonitor(120);

  let currentSnapshot: SessionSnapshot | null = options?.initialSnapshot ?? null;
  let activeEvent: StageEvent | null = null;
  let bookmarkEvent: StageEvent | null = null;
  let currentVenue: VenueTheme = currentSnapshot?.session.venue_theme ?? "hd2d_hall";
  let lastSessionId: string | null = currentSnapshot?.session.id ?? null;
  let manualVenueOverride = false;

  const rendererCache = new Map<VenueTheme, VenueRenderer>();
  let compositor: Hd2dCompositor | null = null;
  let canvasSource: CanvasSource | null = null;
  let stageTexture: Texture | null = null;
  let stageSprite: Sprite | null = null;
  let overlayLayer: Container | null = null;
  let hitLayer: Container | null = null;
  let fxLayer: Container | null = null;
  let jumbotronStageText: Text | null = null;
  let jumbotronTopicText: Text | null = null;

  let heatLevel = BASE_HEAT;
  let targetHeat = BASE_HEAT;
  let elapsedSec = 0;
  let lastTelemetryPublishMs = 0;
  let audienceClapTimer = 0;
  let upvoteBurstTimer = 0;
  let rebuttalTimer = 0;

  const hitNodes = new Map<string, HitNode>();
  const hopTimers = new Map<string, number>();
  const particles: Particle[] = [];

  let viewScale = 1;
  let viewOffsetX = 0;
  let viewOffsetY = 0;

  const publishTelemetry = () => {
    const telemetry = perfMonitor.getTelemetry();
    if (typeof window !== "undefined") {
      (window as WindowWithPerf).__AIFORUM_PERF__ = telemetry;
    }
  };

  const ensureRenderer = (venue: VenueTheme): VenueRenderer => {
    const cached = rendererCache.get(venue);
    if (cached) {
      return cached;
    }
    const created = createVenueRenderer(venue);
    rendererCache.set(venue, created);
    return created;
  };

  const spawnParticles = (
    x: number,
    y: number,
    color: string,
    count: number,
    kind: "burst" | "heart" | "ring",
  ) => {
    if (!initialized || !fxLayer) return;
    const tier = perfMonitor.getTelemetry().qualityTier;
    if (tier === "minimal") return;
    const actualCount = tier === "reduced" ? Math.max(1, Math.floor(count / 2)) : count;

    if (kind === "ring") {
      const ring = new Graphics();
      ring.circle(0, 0, 14).stroke({ width: 2, color, alpha: 0.9 });
      ring.x = Math.round(x);
      ring.y = Math.round(y);
      fxLayer.addChild(ring);
      particles.push({ graphic: ring, vx: 0, vy: -8, life: 0.7, maxLife: 0.7 });
      return;
    }

    for (let i = 0; i < actualCount; i += 1) {
      const dot = new Graphics();
      const size = kind === "heart" ? 5 : 4;
      dot.rect(-size / 2, -size / 2, size, size).fill(color);
      dot.x = Math.round(x + (Math.random() - 0.5) * 18);
      dot.y = Math.round(y + (Math.random() - 0.5) * 10);
      fxLayer.addChild(dot);

      const angle = (Math.PI * 2 * i) / actualCount + Math.random() * 0.4;
      const speed = kind === "heart" ? 18 + Math.random() * 14 : 36 + Math.random() * 34;
      particles.push({
        graphic: dot,
        vx: kind === "heart" ? (Math.random() - 0.5) * 18 : Math.cos(angle) * speed,
        vy: kind === "heart" ? -28 - Math.random() * 22 : Math.sin(angle) * speed - 18,
        life: 0.8 + Math.random() * 0.35,
        maxLife: 1.15,
      });
    }
  };

  const updateViewportTransform = () => {
    if (!stageSprite) return;
    const w = Math.max(1, app.screen.width);
    const h = Math.max(1, app.screen.height);
    // Cover-free uniform fit (container is aspect-video so this fills edge-to-edge cleanly)
    viewScale = Math.min(w / LOGICAL_W, h / LOGICAL_H);
    const drawW = LOGICAL_W * viewScale;
    const drawH = LOGICAL_H * viewScale;
    viewOffsetX = Math.round((w - drawW) / 2);
    viewOffsetY = Math.round((h - drawH) / 2);
    stageSprite.x = viewOffsetX;
    stageSprite.y = viewOffsetY;
    stageSprite.width = drawW;
    stageSprite.height = drawH;
  };

  const syncJumbotronOverlay = (rect: {
    x: number;
    y: number;
    w: number;
    h: number;
    accent: string;
  }) => {
    if (!jumbotronStageText || !jumbotronTopicText) return;
    const effectiveEvent = bookmarkEvent ?? activeEvent;
    const stage: ForumStage =
      effectiveEvent?.stage ?? currentSnapshot?.session.current_stage ?? "keynote";
    const prefix = bookmarkEvent ? "★ 북마크 · " : "";
    jumbotronStageText.text = `${prefix}${STAGE_LABELS[stage]}`;
    jumbotronStageText.style.fill = rect.accent;
    const stageFont = Math.max(9, Math.min(13, Math.round(7.8 * viewScale)));
    const topicFont = Math.max(8, Math.min(12, Math.round(6.6 * viewScale)));
    jumbotronStageText.style.fontSize = stageFont;
    jumbotronTopicText.style.fontSize = topicFont;

    const innerW = rect.w * viewScale - 16;
    const maxChars = Math.max(12, Math.floor(innerW / Math.max(6, topicFont * 0.92)));
    const rawSnippet =
      effectiveEvent?.summary ||
      currentSnapshot?.frame?.tension_axes?.[0] ||
      currentSnapshot?.session.topic ||
      "AI 포럼 스테이지 준비 중";
    jumbotronTopicText.text =
      rawSnippet.length > maxChars ? `${rawSnippet.slice(0, maxChars - 1)}…` : rawSnippet;

    const jx = viewOffsetX + rect.x * viewScale;
    const jy = viewOffsetY + rect.y * viewScale;
    jumbotronStageText.x = Math.round(jx + 8);
    jumbotronStageText.y = Math.round(jy + 5 * Math.max(0.8, viewScale * 0.55));
    jumbotronTopicText.x = Math.round(jx + 8);
    jumbotronTopicText.y = Math.round(jumbotronStageText.y + stageFont + 4);
  };

  const syncHitNodes = (
    anchors: readonly VenueAnchorSpec[],
    states: Readonly<Record<string, CharacterActionState>>,
  ) => {
    if (!hitLayer) return;
    const activeSet = new Set(anchors.map((a) => a.participant.id));
    for (const [id, node] of hitNodes.entries()) {
      if (!activeSet.has(id)) {
        hitLayer.removeChild(node.container);
        node.container.destroy({ children: true });
        hitNodes.delete(id);
      }
    }

    const labelSize = Math.max(8, Math.min(11, Math.round(5.6 * viewScale)));

    for (const anchor of anchors) {
      const p = anchor.participant;
      const sx = Math.round(viewOffsetX + anchor.anchorX * viewScale);
      const sy = Math.round(viewOffsetY + anchor.anchorY * viewScale);
      const labelY = Math.round(viewOffsetY + anchor.labelY * viewScale) - sy;
      const actionState = states[p.id] ?? "listening";

      let node = hitNodes.get(p.id);
      if (!node) {
        const nodeContainer = new Container();
        nodeContainer.eventMode = "static";
        nodeContainer.cursor = "pointer";

        const hitAreaBox = new Graphics();
        const label = new Text({
          text: shortParticipantName(p.name),
          style: {
            fontFamily: "monospace",
            fontSize: labelSize,
            fontWeight: "bold",
            fill: "#f8fafc",
            stroke: { color: "#090b16", width: 2.5 },
          },
        });
        label.anchor.set(0.5, 0);

        nodeContainer.addChild(hitAreaBox, label);
        nodeContainer.on("pointerdown", () => {
          const current = hitNodes.get(p.id);
          if (!current) return;
          hopTimers.set(p.id, 0.28);
          spawnParticles(current.screenX, current.screenY - 22, "#fbbf24", 6, "burst");
          options?.onCharacterSelect?.({
            participant: current.participant,
            x: current.screenX,
            y: current.screenY,
            innerThought:
              (bookmarkEvent ?? activeEvent)?.speaker_id === current.participant.id
                ? (bookmarkEvent ?? activeEvent)?.inner_thought
                : undefined,
            actionState: current.actionState,
          });
        });

        hitLayer.addChild(nodeContainer);
        node = {
          participant: p,
          container: nodeContainer,
          hitAreaBox,
          label,
          anchorX: anchor.anchorX,
          anchorY: anchor.anchorY,
          screenX: sx,
          screenY: sy,
          actionState,
        };
        hitNodes.set(p.id, node);
      }

      node.participant = p;
      node.anchorX = anchor.anchorX;
      node.anchorY = anchor.anchorY;
      node.screenX = sx;
      node.screenY = sy;
      node.actionState = actionState;
      node.container.x = sx;
      node.container.y = sy;

      const boxW = Math.max(30, Math.round(34 * viewScale));
      const boxH = Math.max(40, Math.round(52 * viewScale));
      node.hitAreaBox.clear();
      node.hitAreaBox
        .rect(-boxW / 2, -boxH * 0.48, boxW, boxH)
        .fill({ color: "#ffffff", alpha: 0.001 });
      if (actionState === "speaking") {
        node.hitAreaBox
          .roundRect(-boxW * 0.42, labelY - 2, boxW * 0.84, labelSize + 5, 4)
          .fill({ color: "#0b0f1f", alpha: 0.52 });
      }

      node.label.text = shortParticipantName(p.name);
      node.label.style.fontSize = labelSize;
      node.label.style.fill = actionState === "speaking" ? "#fde68a" : "#f8fafc";
      node.label.y = labelY;
    }
  };

  const renderSingleFrame = () => {
    if (!initialized || destroyed || !compositor || !canvasSource) return;
    const renderer = ensureRenderer(currentVenue);
    const participants = currentSnapshot?.session.participants ?? makeShowcaseParticipants();
    const effectiveEvent = bookmarkEvent ?? activeEvent;
    const states = deriveCharacterStates(currentSnapshot, effectiveEvent);

    const hopOffsets: Record<string, number> = {};
    for (const [id, timer] of hopTimers.entries()) {
      hopOffsets[id] = -Math.round(Math.sin((timer / 0.28) * Math.PI) * 8);
    }

    const tier = perfMonitor.getTelemetry().qualityTier;
    const frame = renderer.render(
      {
        participants,
        characterStates: states,
        heatPct: Math.min(1, Math.max(0.08, heatLevel / 100)),
        rebuttalActive: rebuttalTimer > 0 || effectiveEvent?.speech_act === "rebuttal",
        audienceClapping: audienceClapTimer > 0,
        upvoteBurst: upvoteBurstTimer > 0,
        isPreview: false,
        hopOffsets,
      },
      elapsedSec,
    );

    compositor.composite(frame.scene, elapsedSec, tier);
    canvasSource.update();
    syncJumbotronOverlay(frame.jumbotronRect);
    syncHitNodes(frame.anchors, states);
  };

  const onTick = () => {
    if (destroyed || !initialized) return;
    const deltaMs = app.ticker.deltaMS;
    const dt = Math.min(0.05, deltaMs / 1000);
    elapsedSec += dt;

    perfMonitor.recordFrame(deltaMs);
    const nowMs = performance.now();
    if (nowMs - lastTelemetryPublishMs >= TELEMETRY_PUBLISH_INTERVAL_MS) {
      lastTelemetryPublishMs = nowMs;
      publishTelemetry();
    }

    heatLevel += (targetHeat - heatLevel) * Math.min(1, dt * 3);
    targetHeat = Math.max(BASE_HEAT, targetHeat - dt * 1.4);

    if (audienceClapTimer > 0) audienceClapTimer = Math.max(0, audienceClapTimer - dt);
    if (upvoteBurstTimer > 0) upvoteBurstTimer = Math.max(0, upvoteBurstTimer - dt);
    if (rebuttalTimer > 0) rebuttalTimer = Math.max(0, rebuttalTimer - dt);

    for (const [id, timer] of hopTimers.entries()) {
      const next = Math.max(0, timer - dt);
      if (next === 0) {
        hopTimers.delete(id);
      } else {
        hopTimers.set(id, next);
      }
    }

    renderSingleFrame();

    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        fxLayer?.removeChild(p.graphic);
        p.graphic.destroy();
        particles.splice(i, 1);
        continue;
      }
      p.graphic.x += p.vx * dt;
      p.graphic.y += p.vy * dt;
      p.graphic.alpha = Math.max(0, p.life / p.maxLife);
    }
  };

  void app
    .init({
      resizeTo: container,
      background: "#0a0f1e",
      antialias: false,
      roundPixels: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    })
    .then(() => {
      if (destroyed) {
        app.destroy(true, { children: true });
        return;
      }

      initialized = true;
      container.replaceChildren(app.canvas);

      compositor = new Hd2dCompositor(LOGICAL_W * LIVE_SCALE, LOGICAL_H * LIVE_SCALE);
      canvasSource = new CanvasSource({
        resource: compositor.canvas,
        scaleMode: "nearest",
      });
      stageTexture = new Texture({ source: canvasSource });
      stageSprite = new Sprite(stageTexture);

      overlayLayer = new Container();
      hitLayer = new Container();
      fxLayer = new Container();

      jumbotronStageText = new Text({
        text: STAGE_LABELS.keynote,
        style: {
          fontFamily: "monospace",
          fontSize: 11,
          fontWeight: "bold",
          fill: "#fbbf24",
          stroke: { color: "#090b16", width: 2 },
        },
      });
      jumbotronTopicText = new Text({
        text: "AI 포럼 스테이지 준비 중",
        style: {
          fontFamily: "monospace",
          fontSize: 10,
          fill: "#f1f5f9",
          stroke: { color: "#090b16", width: 2 },
        },
      });

      overlayLayer.addChild(jumbotronStageText, jumbotronTopicText);
      app.stage.addChild(stageSprite, overlayLayer, hitLayer, fxLayer);

      updateViewportTransform();
      renderSingleFrame();

      app.renderer.on("resize", () => {
        if (destroyed) return;
        updateViewportTransform();
        renderSingleFrame();
      });

      app.ticker.add(onTick);
      publishTelemetry();
    });

  return {
    syncSnapshot(snapshot: SessionSnapshot) {
      currentSnapshot = snapshot;
      if (snapshot.session.id !== lastSessionId) {
        lastSessionId = snapshot.session.id;
        manualVenueOverride = false;
      }
      if (!manualVenueOverride && snapshot.session.venue_theme) {
        currentVenue = snapshot.session.venue_theme;
      }
      if (snapshot.stage_events && snapshot.stage_events.length > 0 && !activeEvent) {
        activeEvent = snapshot.stage_events[snapshot.stage_events.length - 1];
      }
      if (initialized && !destroyed) {
        renderSingleFrame();
      }
    },

    setVenue(venue: VenueTheme) {
      currentVenue = venue;
      manualVenueOverride = true;
      if (initialized && !destroyed) {
        renderSingleFrame();
      }
    },

    applyEvent(event: StageEvent) {
      activeEvent = event;
      const fx = mapSpeechActEffect(event.speech_act);
      targetHeat = Math.min(
        100,
        Math.max(10, targetHeat + fx.heatBoost + (event.choreography?.heat_delta ?? 0)),
      );

      if (event.speech_act === "synthesis" || event.speech_act === "answer") {
        audienceClapTimer = 1.8;
      }
      if (event.speech_act === "rebuttal") {
        rebuttalTimer = 2.6;
      }

      hopTimers.set(event.speaker_id, 0.28);
      const node = hitNodes.get(event.speaker_id);
      if (node) {
        if (fx.kind === "spark") {
          spawnParticles(node.screenX, node.screenY - 22, fx.color, 10, "burst");
        } else if (fx.kind === "ring") {
          spawnParticles(node.screenX, node.screenY, fx.color, 1, "ring");
        } else if (fx.kind === "pulse") {
          spawnParticles(app.screen.width * 0.5, 44, fx.color, 8, "burst");
        }
      }

      if (initialized && !destroyed) {
        renderSingleFrame();
      }
    },

    triggerUpvoteFx() {
      audienceClapTimer = 1.4;
      upvoteBurstTimer = 2.4;
      if (!initialized) return;
      spawnParticles(app.screen.width * 0.5, app.screen.height * 0.72, "#f43f5e", 10, "heart");
      targetHeat = Math.min(100, targetHeat + 5);
    },

    highlightBookmark(event: StageEvent | null) {
      bookmarkEvent = event;
      if (initialized && !destroyed) {
        renderSingleFrame();
      }
    },

    getPerfTelemetry() {
      return perfMonitor.getTelemetry();
    },

    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (initialized) {
        app.ticker.remove(onTick);
        hitNodes.clear();
        hopTimers.clear();
        rendererCache.clear();
        particles.length = 0;
        stageTexture?.destroy(true);
        stageTexture = null;
        canvasSource = null;
        app.destroy(true, { children: true });
      }
    },
  };
}

export { computeVenueAnchors };
