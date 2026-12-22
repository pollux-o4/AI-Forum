import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { PROTOCOL_SCHEMA_VERSION, type StageEvent } from "./forum";
import { computeForumHeat } from "./heat";

function makeEvent(seq: number, heatDelta: number): StageEvent {
  return {
    id: `evt-${seq}`,
    session_id: "sess-1",
    schema_version: PROTOCOL_SCHEMA_VERSION,
    seq,
    phase_id: "p1",
    stage: "panel",
    speaker_id: "a",
    speech_act: "claim",
    summary: "s",
    body: "b",
    choreography: { spotlight_id: "a", heat_delta: heatDelta },
    token_count: 1,
    timestamp: "2026-12-21T00:00:00Z",
  };
}

describe("computeForumHeat", () => {
  it("always returns a value in 0..100", async () => {
    await fc.assert(
      fc.property(fc.array(fc.integer({ min: -500, max: 500 }), { maxLength: 30 }), (deltas) => {
        const heat = computeForumHeat(deltas.map((d, i) => makeEvent(i + 1, d)));
        expect(heat).toBeGreaterThanOrEqual(0);
        expect(heat).toBeLessThanOrEqual(100);
      }),
    );
  });

  it("starts at 20 and clamps sums to 0..100", () => {
    expect(computeForumHeat([])).toBe(20);
    expect(computeForumHeat([makeEvent(1, 15), makeEvent(2, 25)])).toBe(60);
    expect(computeForumHeat([makeEvent(1, 120)])).toBe(100);
    expect(computeForumHeat([makeEvent(1, -50)])).toBe(0);
  });
});
