import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_BLUEPRINT,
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
import { assignMarks } from "./cast/blocking";
import { deriveCharacterStates } from "./cast/reactions";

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
        phases: DEFAULT_BLUEPRINT.map((item, i) => ({
          id: `phase-${i + 1}`,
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

describe("twin_001: stage character states and seat spacing", () => {
  it("has nobody speaking before start (draft, no events)", () => {
    const participants = [
      makeParticipant("k1", "keynote_speaker"),
      makeParticipant("p1", "presenter"),
      makeParticipant("m1", "moderator"),
      makeParticipant("a1", "audience"),
    ];
    for (const stage of FORUM_STAGES) {
      const states = deriveCharacterStates(makeSnapshot(participants, stage, "draft"), null);
      expect(Object.values(states).filter((s) => s === "speaking")).toHaveLength(0);
    }
  });

  it("marks exactly the active speaker as speaking when no choreography reactions exist", () => {
    const participants = [
      makeParticipant("k1", "keynote_speaker"),
      makeParticipant("p1", "presenter"),
      makeParticipant("g1", "guest_panelist"),
      makeParticipant("m1", "moderator"),
      makeParticipant("a1", "audience"),
    ];
    const ids = participants.map((p) => p.id);

    fc.assert(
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

  it("keeps assigned mark homes at least 28px apart for 1..6 speakers", () => {
    const rolesArb = fc.array(fc.constantFrom(...SPEAKER_ROLES), { minLength: 1, maxLength: 6 });

    fc.assert(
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
