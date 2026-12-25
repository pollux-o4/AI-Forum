import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type CharacterActionState,
  FORUM_STAGES,
  type ForumStage,
  type Participant,
  type ParticipantRole,
  PROTOCOL_SCHEMA_VERSION,
  type SessionSnapshot,
  SPEECH_ACTS,
  type SpeechAct,
  type StageEvent,
} from "../protocol/forum";
import { runFeature } from "../testGherkin";
import { assignMarks } from "./cast/blocking";
import { deriveCharacterStates } from "./cast/reactions";
import { lightPlate, type Rig } from "./raster/light";
import { blotch, Plate } from "./raster/plate";
import { finish } from "./raster/steps";
import { makeRamp } from "./raster/surface";
import { StageMood } from "./render/mood";
import { VENUES } from "./venues";
import type { Venue } from "./venues/venue";

const SPEAKER_ROLES: readonly ParticipantRole[] = [
  "keynote_speaker",
  "presenter",
  "guest_panelist",
  "moderator",
];

function makeParticipant(id: string, role: ParticipantRole): Participant {
  return {
    id,
    name: id,
    role,
    perspective: { domain: "test", lens: "test", provocation_level: 50 },
  };
}

function makeSnapshot(
  participants: Participant[],
  stage: ForumStage,
  status: SessionSnapshot["session"]["status"] = "running",
): SessionSnapshot {
  return {
    session: {
      id: "sess-1",
      schema_version: PROTOCOL_SCHEMA_VERSION,
      topic: "Test",
      blueprint: {
        id: "bp-1",
        name: "Default",
        phases: FORUM_STAGES.map((item, i) => ({
          id: `phase-${i + 1}`,
          stage: item,
          title: item,
          purpose: item,
          execution_mode: "sequential",
          required_artifact: "discussion_frame",
          allow_dynamic_next: false,
        })),
      },
      current_phase_index: 0,
      current_stage: stage,
      control_mode: "auto_mode",
      status,
      participants,
      created_at: "2026-12-21T00:00:00Z",
      updated_at: "2026-12-21T00:00:00Z",
    },
  };
}

function makeEvent(stage: ForumStage, speechAct: SpeechAct, speakerId: string): StageEvent {
  return {
    id: "evt-1",
    session_id: "sess-1",
    schema_version: PROTOCOL_SCHEMA_VERSION,
    seq: 1,
    phase_id: "phase-1",
    stage,
    speaker_id: speakerId,
    speech_act: speechAct,
    summary: "s",
    body: "b",
    token_count: 10,
    timestamp: "2026-12-21T00:00:01Z",
  };
}

const DUO_STAGE = "panel";

class Hall {
  readonly mood = new StageMood(false);
  constructor(public snapshot: SessionSnapshot = makeSnapshot([], DUO_STAGE)) {}
  states: Record<string, CharacterActionState> = {};

  open(names: string[], status: "draft" | "running"): void {
    const cast = names.map((id) => makeParticipant(id, "guest_panelist"));
    this.snapshot = makeSnapshot(cast, DUO_STAGE, status);
    this.states = deriveCharacterStates(this.snapshot, null);
  }
  speak(id: string, act: string, target_id?: string): void {
    const event = { ...makeEvent(DUO_STAGE, act as SpeechAct, id), target_id };
    this.states = deriveCharacterStates(this.snapshot, event);
    this.mood.react(event, null);
  }
  get speakers(): string[] {
    return Object.keys(this.states).filter((id) => this.states[id] === "speaking");
  }
}

runFeature("twin_001", "behavior/TWIN-001--digital-twin-interaction.md", () => new Hall(), {
  "연사 {}와 {}가 있는 포럼을 아직 시작하지 않았다": (hall, a, b) => hall.open([a, b], "draft"),
  "연사 {}와 {}가 있는 포럼이 진행 중이다": (hall, a, b) => hall.open([a, b], "running"),
  "{}가 {} 발언을 한다": (hall, id, act) => hall.speak(id, act),
  "{}가 {}에게 {} 발언을 한다": (hall, id, target, act) => hall.speak(id, act, target),
  "말하는 연사가 없다": (hall) => expect(hall.speakers).toEqual([]),
  "{}만 말한다": (hall, id) => expect(hall.speakers).toEqual([id]),
  "{}의 모습은 {}이다": (hall, id, state) => expect(hall.states[id]).toBe(state),
  "불꽃이 튄다": (hall) => expect(hall.mood.has("sparks")).toBe(true),
  "박수가 나온다": (hall) => expect(hall.mood.has("applause")).toBe(true),
  "{}초 뒤에는 효과가 모두 그친다": (hall, seconds) => {
    hall.mood.step(Number(seconds));
    expect(hall.mood.busy).toBe(false);
  },
});

describe("twin_001: stage character states and seat spacing", () => {
  it("marks exactly the active speaker as speaking when no choreography reactions exist", async () => {
    const participants = [
      makeParticipant("k1", "keynote_speaker"),
      makeParticipant("p1", "presenter"),
      makeParticipant("g1", "guest_panelist"),
      makeParticipant("m1", "moderator"),
      makeParticipant("a1", "audience"),
    ];
    const ids = participants.map((p) => p.id);

    await fc.assert(
      fc.property(
        fc.constantFrom(...FORUM_STAGES),
        fc.constantFrom(...SPEECH_ACTS),
        fc.constantFrom(...ids),
        (stage, speechAct, speakerId) => {
          const states = deriveCharacterStates(
            makeSnapshot(participants, stage),
            makeEvent(stage, speechAct, speakerId),
          );
          const speakers = Object.entries(states)
            .filter(([, s]) => s === "speaking")
            .map(([id]) => id);
          expect(speakers).toEqual([speakerId]);
        },
      ),
    );
  });

  it("keeps assigned mark homes at least 28px apart for 1..6 speakers", async () => {
    const rolesArb = fc.array(fc.constantFrom(...SPEAKER_ROLES), { minLength: 1, maxLength: 6 });

    await fc.assert(
      fc.property(rolesArb, (roles) => {
        const marks = assignMarks(roles.map((r, i) => makeParticipant(`p-${i}`, r)));
        for (let i = 0; i < marks.length; i += 1) {
          for (let j = i + 1; j < marks.length; j += 1) {
            const dx = marks[i].home.x - marks[j].home.x;
            const dy = marks[i].home.y - marks[j].home.y;
            expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(28);
          }
        }
      }),
    );
  });
});

describe("twin_001: lit stage", () => {
  const paint = ({ paintSet }: Venue) => {
    const plate = new Plate();
    finish(paintSet(plate));
    return plate;
  };

  it.each(Object.keys(VENUES) as (keyof typeof VENUES)[])(
    "%s fills every stage pixel and bakes the same picture twice",
    async (id) => {
      const venue = await VENUES[id]();
      const { rig } = venue;
      const plate = paint(venue);
      expect(plate.ramp.includes(0)).toBe(false);
      const again = lightPlate(paint(venue), rig).rgba;
      expect(lightPlate(plate, rig).rgba.every((value, i) => value === again[i])).toBe(true);
    },
  );

  it("never darkens a surface when a white lamp is added", async () => {
    const ramp = makeRamp("#101010 #404040 #808080 #c0c0c0 #f0f0f0");
    const base: Rig = {
      ambient: () => 0.2,
      sky: 0,
      key: { dir: [0, 0, 1], power: 0.2, color: [255, 255, 255] },
      lamps: [],
      haze: { color: [0, 0, 0], amount: () => 0 },
    };
    const lampArb = fc.record({
      x: fc.integer({ min: -10, max: 30 }),
      y: fc.integer({ min: -10, max: 30 }),
      radius: fc.integer({ min: 4, max: 60 }),
      power: fc.double({ min: 0, max: 1, noNaN: true }),
    });
    await fc.assert(
      fc.property(lampArb, (lamp) => {
        const plate = new Plate(16, 16);
        plate.ball(8, 8, 7, 7, { ramp, tone: 0, z: 0.5 });
        const dark = lightPlate(plate, base).rgba;
        const lamps = [{ ...lamp, color: [255, 255, 255] as const }];
        const lit = lightPlate(plate, { ...base, lamps }).rgba;
        expect(lit.every((value, i) => value >= dark[i])).toBe(true);
      }),
    );
  });

  it("bakes the same picture whether a plate is fresh or reused", async () => {
    const ramp = makeRamp("#101010 #808080 #f0f0f0");
    const blob = fc.record({
      x: fc.integer({ min: -4, max: 36 }),
      y: fc.integer({ min: -4, max: 28 }),
      r: fc.integer({ min: 1, max: 9 }),
      z: fc.double({ min: 0, max: 1, noNaN: true }),
    });
    const scene = fc.array(blob, { maxLength: 5 });
    const { rig } = await VENUES.cyber_neon();
    const paint = (plate: Plate, blobs: { x: number; y: number; r: number; z: number }[]) => {
      for (const { x, y, r, z } of blobs) plate.ball(x, y, r, r, { ramp, tone: 0.2, z });
      return lightPlate(plate, rig);
    };
    await fc.assert(
      fc.property(scene, scene, (before, after) => {
        const reused = new Plate(32, 24);
        paint(reused, before);
        reused.clear();
        expect(paint(reused, after)).toEqual(paint(new Plate(32, 24), after));
      }),
    );
  });

  it("reads the same blotch in any order", async () => {
    const spot = fc.tuple(
      fc.integer({ min: -90, max: 90 }),
      fc.integer({ min: -90, max: 90 }),
      fc.integer({ min: 2, max: 40 }),
      fc.integer({ min: 0, max: 5 }),
    );
    await fc.assert(
      fc.property(spot, spot, (a, b) => {
        const first = blotch(...a);
        blotch(...b);
        expect(blotch(...a)).toBe(first);
      }),
    );
  });
});
