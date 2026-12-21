import { Application, Container, Graphics, Text } from "pixi.js";
import type {
  CharacterActionState,
  ForumStage,
  Participant,
  PerfTelemetry,
  SessionSnapshot,
  StageCharacterSelection,
  StageEvent,
} from "../protocol/forum";
import { FramePerfMonitor } from "./perfMonitor";
import {
  defaultSpriteProvider,
  deriveCharacterStates,
  mapSpeechActEffect,
  type SpriteProvider,
} from "./pixelSprites";

interface StageOptions {
  onCharacterSelect?: (selection: StageCharacterSelection) => void;
  initialSnapshot?: SessionSnapshot | null;
}

export interface StageHandle {
  syncSnapshot(snapshot: SessionSnapshot): void;
  applyEvent(event: StageEvent): void;
  triggerUpvoteFx(): void;
  highlightBookmark(event: StageEvent | null): void;
  getPerfTelemetry(): PerfTelemetry;
  destroy(): void;
}

interface CharacterNode {
  participant: Participant;
  container: Container;
  sprite: Graphics;
  label: Text;
  baseX: number;
  baseY: number;
  actionState: CharacterActionState;
  hopTimer: number;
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
const BASE_HEAT = 24;

/**
 * Mounts an isolated PixiJS v8 2D pixel-art auditorium canvas inside the given container.
 * Safe against React StrictMode double-mount and Vite HMR reloads.
 */
export function mountPixelStage(container: HTMLElement, options?: StageOptions): StageHandle {
  let destroyed = false;
  let initialized = false;
  const app = new Application();
  const perfMonitor = new FramePerfMonitor(120);
  const spriteProvider: SpriteProvider = defaultSpriteProvider;

  let currentSnapshot: SessionSnapshot | null = options?.initialSnapshot ?? null;
  let activeEvent: StageEvent | null = null;
  let bookmarkEvent: StageEvent | null = null;
  let heatLevel = BASE_HEAT;
  let targetHeat = BASE_HEAT;
  let elapsedSec = 0;
  let lastTelemetryPublishMs = 0;

  let sceneRoot: Container | null = null;
  let bgGraphics: Graphics | null = null;
  let jumbotronBg: Graphics | null = null;
  let jumbotronStageText: Text | null = null;
  let jumbotronTopicText: Text | null = null;
  let heatBarFill: Graphics | null = null;
  let characterLayer: Container | null = null;
  let fxLayer: Container | null = null;
  let audienceLayer: Container | null = null;

  const characterNodes = new Map<string, CharacterNode>();
  const particles: Particle[] = [];
  const audienceSprites: { graphic: Graphics; baseX: number; baseY: number; phase: number }[] = [];
  let audienceClapTimer = 0;

  const publishTelemetry = () => {
    const telemetry = perfMonitor.getTelemetry();
    if (typeof window !== "undefined") {
      (window as WindowWithPerf).__AIFORUM_PERF__ = telemetry;
    }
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

  const drawAuditorium = (width: number, height: number) => {
    if (!bgGraphics || !jumbotronBg || !jumbotronStageText || !jumbotronTopicText || !heatBarFill) {
      return;
    }

    const w = Math.max(320, Math.round(width));
    const h = Math.max(240, Math.round(height));
    const stageTop = Math.round(h * 0.46);
    const stageBottom = Math.round(h * 0.74);

    bgGraphics.clear();
    // Dark navy auditorium wall
    bgGraphics.rect(0, 0, w, h).fill("#0a0f1e");

    // Subtle acoustic wall panels
    for (let x = 16; x < w - 16; x += 28) {
      bgGraphics.rect(x, 12, 16, stageTop - 24).fill({ color: "#111936", alpha: 0.75 });
    }

    // Ambient warm amber spotlight cones
    const isNarrow = w < 520;
    const podiumX = Math.round(w * (isNarrow ? 0.16 : 0.22));
    const panelX = Math.round(w * (isNarrow ? 0.69 : 0.7));
    bgGraphics
      .poly([
        podiumX - 24,
        0,
        podiumX + 24,
        0,
        podiumX + 95,
        stageBottom,
        podiumX - 95,
        stageBottom,
      ])
      .fill({ color: "#f59e0b", alpha: 0.08 });
    bgGraphics
      .poly([panelX - 36, 0, panelX + 36, 0, panelX + 145, stageBottom, panelX - 145, stageBottom])
      .fill({ color: "#38bdf8", alpha: 0.06 });

    // Wood stage floor tiles
    bgGraphics.rect(0, stageTop, w, stageBottom - stageTop).fill("#271c19");
    for (let y = stageTop; y < stageBottom; y += 12) {
      bgGraphics.rect(0, y, w, 2).fill({ color: "#3b2a24", alpha: 0.75 });
    }
    bgGraphics.rect(0, stageTop, w, 4).fill("#78350f");
    bgGraphics.rect(0, stageBottom - 6, w, 6).fill("#0f172a");

    // Keynote podium (left-center)
    const podiumTopY = Math.round(stageTop + (stageBottom - stageTop) * 0.36);
    bgGraphics.rect(podiumX - 24, podiumTopY, 48, 38).fill("#92400e");
    bgGraphics.rect(podiumX - 28, podiumTopY - 4, 56, 8).fill("#d97706");
    bgGraphics.rect(podiumX - 20, podiumTopY + 8, 40, 22).fill("#1e293b");

    // Panel roundtable (right-center)
    const tableW = isNarrow ? Math.round(w * 0.48) : Math.min(300, Math.round(w * 0.38));
    const tableX = Math.round(panelX - tableW / 2);
    const tableY = Math.round(stageTop + (stageBottom - stageTop) * 0.42);
    bgGraphics.rect(tableX, tableY, tableW, 24).fill("#1e293b");
    bgGraphics.rect(tableX - 4, tableY - 4, tableW + 8, 6).fill("#334155");
    // Tabletop microphones
    for (let i = 0; i < 3; i += 1) {
      const mx = Math.round(tableX + ((i + 1) * tableW) / 4);
      bgGraphics.rect(mx - 2, tableY - 12, 4, 8).fill("#94a3b8");
      bgGraphics.rect(mx - 3, tableY - 14, 6, 3).fill("#38bdf8");
    }

    // Audience gallery backdrop
    bgGraphics.rect(0, stageBottom, w, h - stageBottom).fill("#070b17");
    for (let row = 0; row < 2; row += 1) {
      const ry = Math.round(stageBottom + 24 + row * 38);
      bgGraphics.rect(0, ry + 14, w, 3).fill({ color: "#1e293b", alpha: 0.65 });
    }

    // Jumbotron frame (top center)
    const jumboW = isNarrow ? w - 24 : Math.min(480, Math.round(w * 0.72));
    const jumboH = 72;
    const jumboX = Math.round((w - jumboW) / 2);
    const jumboY = 12;
    jumbotronBg.clear();
    jumbotronBg.rect(jumboX - 3, jumboY - 3, jumboW + 6, jumboH + 6).fill("#f59e0b");
    jumbotronBg.rect(jumboX, jumboY, jumboW, jumboH).fill("#0f172a");
    jumbotronBg.rect(jumboX + 4, jumboY + 4, jumboW - 8, 2).fill("#334155");

    jumbotronStageText.x = jumboX + 12;
    jumbotronStageText.y = jumboY + 9;
    jumbotronTopicText.x = jumboX + 12;
    jumbotronTopicText.y = jumboY + 32;
    jumbotronTopicText.style.wordWrap = false;
    jumbotronTopicText.style.wordWrapWidth = jumboW - 24;

    const barX = jumboX + 12;
    const barY = jumboY + jumboH - 13;
    const barW = jumboW - 24;
    jumbotronBg.rect(barX, barY, barW, 6).fill("#1e293b");
    heatBarFill.x = barX;
    heatBarFill.y = barY;
    heatBarFill.clear();
    const fillW = Math.max(4, Math.round((barW * Math.min(100, Math.max(0, heatLevel))) / 100));
    const heatColor = heatLevel > 75 ? "#ef4444" : heatLevel > 45 ? "#f59e0b" : "#10b981";
    heatBarFill.rect(0, 0, fillW, 6).fill(heatColor);
  };

  const updateJumbotronText = () => {
    if (!jumbotronStageText || !jumbotronTopicText) return;
    const effectiveEvent = bookmarkEvent ?? activeEvent;
    const stage: ForumStage =
      effectiveEvent?.stage ?? currentSnapshot?.session.current_stage ?? "keynote";
    const prefix = bookmarkEvent ? "★ 북마크 리플레이 · " : "";
    jumbotronStageText.text = `${prefix}${STAGE_LABELS[stage]}`;

    const snippet =
      effectiveEvent?.summary ||
      currentSnapshot?.frame?.tension_axes?.[0] ||
      currentSnapshot?.session.topic ||
      "AI 포럼 스테이지 준비 중";
    const maxChars = Math.max(18, Math.floor(app.screen.width < 520 ? 22 : 42));
    jumbotronTopicText.text =
      snippet.length > maxChars ? `${snippet.slice(0, maxChars - 1)}…` : snippet;
  };

  const rebuildAudience = (width: number, height: number) => {
    if (!audienceLayer) return;
    audienceLayer.removeChildren();
    audienceSprites.length = 0;

    const w = Math.max(320, Math.round(width));
    const h = Math.max(240, Math.round(height));
    const stageBottom = Math.round(h * 0.74);
    const cols = Math.max(6, Math.min(16, Math.floor((w - 60) / 48)));

    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const g = new Graphics();
        const x = Math.round(36 + (col * (w - 72)) / Math.max(1, cols - 1) + (row % 2) * 14);
        const y = Math.round(stageBottom + 18 + row * 38);
        g.x = x;
        g.y = y;
        spriteProvider.drawCharacter(g, "audience", "listening", col * 0.4 + row, 2);
        audienceLayer.addChild(g);
        audienceSprites.push({ graphic: g, baseX: x, baseY: y, phase: col * 0.7 + row * 1.3 });
      }
    }
  };

  const layoutCharacters = (width: number, height: number) => {
    if (!characterLayer) return;
    const participants = currentSnapshot?.session.participants ?? [];
    const activeSet = new Set(participants.map((p) => p.id));

    for (const [id, node] of characterNodes.entries()) {
      if (!activeSet.has(id)) {
        characterLayer.removeChild(node.container);
        node.container.destroy({ children: true });
        characterNodes.delete(id);
      }
    }

    const w = Math.max(320, Math.round(width));
    const h = Math.max(240, Math.round(height));
    const stageTop = Math.round(h * 0.46);
    const stageBottom = Math.round(h * 0.74);
    const podiumX = Math.round(w * (w < 520 ? 0.16 : 0.22));
    const panelX = Math.round(w * (w < 520 ? 0.69 : 0.7));
    const standY = Math.round(stageTop + (stageBottom - stageTop) * 0.34);
    const tableW = w < 520 ? Math.round(w * 0.48) : Math.min(300, Math.round(w * 0.38));
    const shortName = (raw: string) => raw.split(/\s*\(/)[0].trim() || raw;

    const states = deriveCharacterStates(currentSnapshot, bookmarkEvent ?? activeEvent);
    const nonAudience = participants.filter((p) => p.role !== "audience");
    const panelMembers = nonAudience.filter(
      (p) => p.role !== "keynote_speaker" && p.role !== "moderator",
    );

    nonAudience.forEach((participant) => {
      let x = panelX;
      let y = standY;
      if (participant.role === "keynote_speaker") {
        x = podiumX;
        y = standY;
      } else if (participant.role === "moderator") {
        x = Math.round(w * (w < 520 ? 0.34 : 0.42));
        y = standY + (w < 520 ? 12 : 8);
      } else {
        const idx = panelMembers.indexOf(participant);
        const total = Math.max(1, panelMembers.length);
        const offset = ((idx + 0.5) / total - 0.5) * tableW;
        x = Math.round(panelX + offset);
        y = standY + 4;
      }

      const actionState = states[participant.id] ?? "listening";
      let node = characterNodes.get(participant.id);

      if (!node) {
        const nodeContainer = new Container();
        nodeContainer.eventMode = "static";
        nodeContainer.cursor = "pointer";

        const sprite = new Graphics();
        const label = new Text({
          text: shortName(participant.name),
          style: {
            fontFamily: "monospace",
            fontSize: w < 520 ? 9 : 11,
            fill: "#f8fafc",
            stroke: { color: "#0a0f1e", width: 2 },
          },
        });
        label.anchor.set(0.5, 0);
        label.y = w < 520 ? 22 : 24;

        nodeContainer.addChild(sprite, label);
        nodeContainer.on("pointerdown", () => {
          const current = characterNodes.get(participant.id);
          if (!current) return;
          current.hopTimer = 0.28;
          spawnParticles(current.baseX, current.baseY - 28, "#fbbf24", 6, "burst");
          options?.onCharacterSelect?.({
            participant: current.participant,
            x: current.baseX,
            y: current.baseY,
            innerThought:
              (bookmarkEvent ?? activeEvent)?.speaker_id === current.participant.id
                ? (bookmarkEvent ?? activeEvent)?.inner_thought
                : undefined,
            actionState: current.actionState,
          });
        });

        characterLayer?.addChild(nodeContainer);
        node = {
          participant,
          container: nodeContainer,
          sprite,
          label,
          baseX: x,
          baseY: y,
          actionState,
          hopTimer: 0,
        };
        characterNodes.set(participant.id, node);
      }

      node.participant = participant;
      node.baseX = x;
      node.baseY = y;
      node.actionState = actionState;
      node.container.x = x;
      node.container.y = y;
      node.label.text = shortName(participant.name);
      node.label.style.fontSize = w < 520 ? 9 : 11;
      node.label.y = w < 520 ? 22 : 24;
      spriteProvider.drawCharacter(
        node.sprite,
        participant.role,
        actionState,
        elapsedSec,
        w < 520 ? 2.5 : 3,
      );
    });
  };

  const refreshAll = () => {
    if (!initialized || destroyed) return;
    const width = app.screen.width;
    const height = app.screen.height;
    updateJumbotronText();
    drawAuditorium(width, height);
    layoutCharacters(width, height);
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

    // Smooth heat gauge easing
    heatLevel += (targetHeat - heatLevel) * Math.min(1, dt * 3);
    targetHeat = Math.max(BASE_HEAT, targetHeat - dt * 1.4);

    if (heatBarFill && jumbotronBg) {
      const w = Math.max(320, Math.round(app.screen.width));
      const jumboW = Math.min(440, Math.round(w * 0.66));
      const barW = jumboW - 24;
      const fillW = Math.max(4, Math.round((barW * Math.min(100, Math.max(0, heatLevel))) / 100));
      const heatColor = heatLevel > 75 ? "#ef4444" : heatLevel > 45 ? "#f59e0b" : "#10b981";
      heatBarFill.clear();
      heatBarFill.rect(0, 0, fillW, 6).fill(heatColor);
    }

    // Animate participant sprites & click hop
    for (const node of characterNodes.values()) {
      let hopY = 0;
      if (node.hopTimer > 0) {
        node.hopTimer = Math.max(0, node.hopTimer - dt);
        hopY = -Math.round(Math.sin((node.hopTimer / 0.28) * Math.PI) * 14);
      }
      node.container.x = node.baseX;
      node.container.y = node.baseY + hopY;
      spriteProvider.drawCharacter(
        node.sprite,
        node.participant.role,
        node.actionState,
        elapsedSec,
        3,
      );
    }

    // Audience clap / bounce
    if (audienceClapTimer > 0) {
      audienceClapTimer = Math.max(0, audienceClapTimer - dt);
    }
    const audienceState: CharacterActionState = audienceClapTimer > 0 ? "applauding" : "listening";
    for (const member of audienceSprites) {
      const idleBounce =
        audienceClapTimer > 0
          ? -Math.abs(Math.round(Math.sin(elapsedSec * 12 + member.phase) * 4))
          : 0;
      member.graphic.y = member.baseY + idleBounce;
      if (perfMonitor.getTelemetry().qualityTier !== "minimal") {
        spriteProvider.drawCharacter(
          member.graphic,
          "audience",
          audienceState,
          elapsedSec + member.phase,
          2,
        );
      }
    }

    // Update FX particles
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

      sceneRoot = new Container();
      bgGraphics = new Graphics();
      jumbotronBg = new Graphics();
      heatBarFill = new Graphics();
      jumbotronStageText = new Text({
        text: STAGE_LABELS.keynote,
        style: {
          fontFamily: "monospace",
          fontSize: 12,
          fontWeight: "bold",
          fill: "#fbbf24",
        },
      });
      jumbotronTopicText = new Text({
        text: "AI 포럼 스테이지 준비 중",
        style: {
          fontFamily: "monospace",
          fontSize: 11,
          fill: "#e2e8f0",
          wordWrap: true,
          wordWrapWidth: 320,
        },
      });

      characterLayer = new Container();
      audienceLayer = new Container();
      fxLayer = new Container();

      sceneRoot.addChild(
        bgGraphics,
        jumbotronBg,
        heatBarFill,
        jumbotronStageText,
        jumbotronTopicText,
        characterLayer,
        audienceLayer,
        fxLayer,
      );
      app.stage.addChild(sceneRoot);

      rebuildAudience(app.screen.width, app.screen.height);
      refreshAll();

      app.renderer.on("resize", (width: number, height: number) => {
        if (destroyed) return;
        drawAuditorium(width, height);
        rebuildAudience(width, height);
        layoutCharacters(width, height);
      });

      app.ticker.add(onTick);
      publishTelemetry();
    });

  return {
    syncSnapshot(snapshot: SessionSnapshot) {
      currentSnapshot = snapshot;
      if (snapshot.stage_events && snapshot.stage_events.length > 0 && !activeEvent) {
        activeEvent = snapshot.stage_events[snapshot.stage_events.length - 1];
      }
      refreshAll();
    },

    applyEvent(event: StageEvent) {
      activeEvent = event;
      const fx = mapSpeechActEffect(event.speech_act);
      targetHeat = Math.min(
        100,
        Math.max(10, targetHeat + fx.heatBoost + (event.choreography?.heat_delta ?? 0)),
      );

      if (event.speech_act === "synthesis" || event.speech_act === "answer") {
        audienceClapTimer = 1.6;
      }

      const speakerNode = characterNodes.get(event.speaker_id);
      if (speakerNode) {
        speakerNode.hopTimer = 0.24;
        if (fx.kind === "spark") {
          spawnParticles(speakerNode.baseX, speakerNode.baseY - 24, fx.color, 10, "burst");
        } else if (fx.kind === "ring") {
          spawnParticles(speakerNode.baseX, speakerNode.baseY, fx.color, 1, "ring");
        } else if (fx.kind === "pulse") {
          spawnParticles(app.screen.width * 0.5, 52, fx.color, 8, "burst");
        }
      }

      refreshAll();
    },

    triggerUpvoteFx() {
      audienceClapTimer = 1.2;
      if (!initialized) return;
      const cx = app.screen.width * 0.5;
      const cy = app.screen.height * 0.72;
      spawnParticles(cx, cy, "#f43f5e", 10, "heart");
      targetHeat = Math.min(100, targetHeat + 5);
    },

    highlightBookmark(event: StageEvent | null) {
      bookmarkEvent = event;
      refreshAll();
    },

    getPerfTelemetry() {
      return perfMonitor.getTelemetry();
    },

    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (initialized) {
        app.ticker.remove(onTick);
        characterNodes.clear();
        particles.length = 0;
        audienceSprites.length = 0;
        app.destroy(true, { children: true });
      }
    },
  };
}
