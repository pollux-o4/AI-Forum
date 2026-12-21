import { describe, expect, it } from "vitest";
import {
  DEFAULT_BLUEPRINT,
  PROTOCOL_SCHEMA_VERSION,
  type SessionSnapshot,
  type StageEvent,
  VENUE_THEMES,
} from "../protocol/forum";
import { FramePerfMonitor } from "./perfMonitor";
import { deriveCharacterStates, mapSpeechActEffect } from "./pixelSprites";
import { computeVenueAnchors, renderVenuePreviewDataUrl } from "./pixelStage";

function makeSnapshot(stage: SessionSnapshot["session"]["current_stage"]): SessionSnapshot {
  return {
    session: {
      id: "sess-1",
      schema_version: PROTOCOL_SCHEMA_VERSION,
      topic: "AI 거버넌스와 오픈소스",
      blueprint: {
        id: "bp-default",
        name: "기본 포럼",
        phases: DEFAULT_BLUEPRINT.map((item, index) => ({
          id: `phase-${index + 1}`,
          stage: item.stage,
          title: item.label,
          purpose: item.purpose,
          execution_mode: "sequential",
          required_artifact: "discussion_frame",
          allow_dynamic_next: false,
        })),
      },
      current_phase_index: 0,
      current_stage: stage,
      control_mode: "auto_mode",
      status: "running",
      participants: [
        {
          id: "keynote-1",
          name: "김기조",
          role: "keynote_speaker",
          perspective: { domain: "policy", lens: "안전 규제", provocation_level: 40 },
        },
        {
          id: "presenter-1",
          name: "이발표",
          role: "presenter",
          perspective: { domain: "systems", lens: "성능 최적화", provocation_level: 65 },
        },
        {
          id: "panel-1",
          name: "박패널",
          role: "guest_panelist",
          perspective: { domain: "ethics", lens: "사회적 영향", provocation_level: 75 },
        },
        {
          id: "mod-1",
          name: "최사회",
          role: "moderator",
          perspective: { domain: "facilitation", lens: "균형 조정", provocation_level: 20 },
        },
        {
          id: "aud-1",
          name: "청중A",
          role: "audience",
          perspective: { domain: "practice", lens: "현업 경험", provocation_level: 50 },
        },
      ],
      created_at: "2026-12-21T00:00:00Z",
      updated_at: "2026-12-21T00:00:00Z",
    },
  };
}

function makeEvent(overrides: Partial<StageEvent>): StageEvent {
  return {
    id: "evt-1",
    session_id: "sess-1",
    schema_version: PROTOCOL_SCHEMA_VERSION,
    seq: 1,
    phase_id: "phase-3",
    stage: "panel",
    speaker_id: "panel-1",
    speech_act: "rebuttal",
    target_id: "presenter-1",
    summary: "반박 요약",
    body: "반박 본문",
    token_count: 120,
    timestamp: "2026-12-21T00:01:00Z",
    ...overrides,
  };
}

describe("twin_001: pixel stage character state derivation", () => {
  it("derives stage-appropriate defaults across keynote, presentation, panel, and qa", () => {
    expect(deriveCharacterStates(makeSnapshot("keynote"), null)["keynote-1"]).toBe("speaking");
    expect(deriveCharacterStates(makeSnapshot("presentation"), null)["presenter-1"]).toBe(
      "speaking",
    );
    expect(deriveCharacterStates(makeSnapshot("panel"), null)["panel-1"]).toBe("thinking");
    expect(deriveCharacterStates(makeSnapshot("qa"), null)["aud-1"]).toBe("raising_hand");
  });

  it("maps rebuttal and synthesis speech acts to character reactions and effects", () => {
    const snapshot = makeSnapshot("panel");
    const rebuttalEvent = makeEvent({
      speech_act: "rebuttal",
      speaker_id: "panel-1",
      target_id: "presenter-1",
    });
    const rebuttalStates = deriveCharacterStates(snapshot, rebuttalEvent);
    expect(rebuttalStates["panel-1"]).toBe("speaking");
    expect(rebuttalStates["presenter-1"]).toBe("rebuttal_ready");
    expect(mapSpeechActEffect("rebuttal").kind).toBe("spark");

    const synthesisEvent = makeEvent({ speech_act: "synthesis", speaker_id: "mod-1" });
    const synthesisStates = deriveCharacterStates(snapshot, synthesisEvent);
    expect(synthesisStates["mod-1"]).toBe("speaking");
    expect(synthesisStates["presenter-1"]).toBe("applauding");
    expect(synthesisStates["aud-1"]).toBe("applauding");
    expect(mapSpeechActEffect("synthesis").kind).toBe("ring");
  });

  it("respects bookmark event choreography overrides", () => {
    const snapshot = makeSnapshot("keynote");
    const bookmark = makeEvent({
      stage: "panel",
      speaker_id: "presenter-1",
      choreography: {
        spotlight_id: "presenter-1",
        heat_delta: 8,
        reactions: { "panel-1": "noting" },
      },
    });
    const states = deriveCharacterStates(snapshot, bookmark);
    expect(states["presenter-1"]).toBe("speaking");
    expect(states["panel-1"]).toBe("noting");
  });
});

describe("perf_001: FramePerfMonitor telemetry and low-power fallback", () => {
  it("computes p50/p95 and stays in full tier for <= 8.33ms frames", () => {
    const monitor = new FramePerfMonitor(120);
    for (let i = 0; i < 40; i += 1) {
      monitor.recordFrame(7.5 + (i % 3) * 0.25);
    }
    const telemetry = monitor.getTelemetry();
    expect(telemetry.qualityTier).toBe("full");
    expect(telemetry.p50Ms).toBeGreaterThanOrEqual(7.5);
    expect(telemetry.p95Ms).toBeLessThanOrEqual(8.33);
    expect(telemetry.droppedFrames).toBe(0);
    expect(telemetry.fps).toBeGreaterThan(100);
  });

  it("degrades to reduced/minimal under sustained heavy frames and recovers", () => {
    const monitor = new FramePerfMonitor(120);
    for (let i = 0; i < 25; i += 1) {
      monitor.recordFrame(12.5);
    }
    expect(monitor.getTelemetry().qualityTier).toBe("reduced");

    for (let i = 0; i < 25; i += 1) {
      monitor.recordFrame(24.0);
    }
    expect(monitor.getTelemetry().qualityTier).toBe("minimal");
    expect(monitor.getTelemetry().droppedFrames).toBeGreaterThan(0);

    for (let i = 0; i < 25; i += 1) {
      monitor.recordFrame(6.0);
    }
    expect(monitor.getTelemetry().qualityTier).toBe("reduced");

    for (let i = 0; i < 25; i += 1) {
      monitor.recordFrame(6.0);
    }
    expect(monitor.getTelemetry().qualityTier).toBe("full");
  });
});

describe("multi-venue HD-2D stage helpers", () => {
  it("computes deterministic non-overlapping anchors for all stage roles", () => {
    const snapshot = makeSnapshot("panel");
    const anchors = computeVenueAnchors(snapshot.session.participants);
    expect(anchors.length).toBe(4);
    const xs = anchors.map((a) => a.anchorX);
    expect(new Set(xs).size).toBe(xs.length);
  });

  it("returns safe empty preview string in non-DOM environments for all venues", () => {
    for (const venue of VENUE_THEMES) {
      expect(typeof renderVenuePreviewDataUrl(venue)).toBe("string");
    }
  });
});
