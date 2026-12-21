import { describe, expect, it } from "vitest";
import { PROTOCOL_SCHEMA_VERSION, type StageEvent } from "../protocol/forum";
import { CharacterPopover } from "./CharacterPopover";
import { InterventionBar } from "./InterventionBar";
import { MobileDrawer } from "./MobileDrawer";
import { ProceedingsModal } from "./ProceedingsModal";
import { SessionCreatorModal } from "./SessionCreatorModal";
import { computeForumHeat, formatSyncStatus, TimelineBar } from "./TimelineBar";

function makeEvent(seq: number, heatDelta: number): StageEvent {
  return {
    id: `evt-${seq}`,
    session_id: "sess-1",
    schema_version: PROTOCOL_SCHEMA_VERSION,
    seq,
    phase_id: "p1",
    stage: "panel",
    speaker_id: "speaker-a",
    speech_act: "claim",
    summary: `summary ${seq}`,
    body: `body ${seq}`,
    choreography: {
      spotlight_id: "speaker-a",
      heat_delta: heatDelta,
    },
    token_count: 10,
    timestamp: "2026-12-21T00:00:00Z",
  };
}

describe("hud helpers and exports", () => {
  it("computes forum heat clamped to 0..100 starting from 20", () => {
    expect(computeForumHeat([])).toBe(20);
    expect(computeForumHeat([makeEvent(1, 15), makeEvent(2, 25)])).toBe(60);
    expect(computeForumHeat([makeEvent(1, 120)])).toBe(100);
    expect(computeForumHeat([makeEvent(1, -50)])).toBe(0);
  });

  it("formats sync statuses in Korean", () => {
    expect(formatSyncStatus("connected")).toBe("실시간");
    expect(formatSyncStatus("live")).toBe("실시간");
    expect(formatSyncStatus("reconnecting")).toBe("재동기화");
    expect(formatSyncStatus("offline")).toBe("오프라인");
  });

  it("exports all studio HUD components", () => {
    expect(typeof TimelineBar).toBe("function");
    expect(typeof InterventionBar).toBe("function");
    expect(typeof CharacterPopover).toBe("function");
    expect(typeof SessionCreatorModal).toBe("function");
    expect(typeof ProceedingsModal).toBe("function");
    expect(typeof MobileDrawer).toBe("function");
  });
});
