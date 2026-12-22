import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Participant, ParticipantRole } from "../protocol/forum";
import { toIntervention } from "../sessionErrors";
import { runFeature } from "../testGherkin";
import {
  assignMarks,
  clampToFloor,
  PODIUM,
  type Point,
  type Positions,
  parsePlacement,
  resolveDrop,
  stepToward,
} from "./cast/blocking";
import { Troupe } from "./cast/troupe";

const makeParticipant = (id: string, role: ParticipantRole = "guest_panelist"): Participant => ({
  id,
  name: id,
  role,
  perspective: { domain: "test", lens: "test", provocation_level: 50 },
});

const EMPTY_FLOOR = { x: 200, y: 200 };
const DT = 1 / 60;

function walkToRest(troupe: Troupe, maxSeconds = 10): void {
  const steps = Math.ceil(maxSeconds / DT);
  for (let i = 0; i < steps; i += 1) troupe.step(DT);
}

class Floor {
  readonly troupe = new Troupe();
  readonly cast: Participant[] = [];
  command: ReturnType<typeof toIntervention> | null = null;
  selected = false;

  enter(id: string, placement: Positions = {}): void {
    this.cast.push(makeParticipant(id));
    this.troupe.recast(this.cast, placement);
  }
  homeOf(id: string): Point {
    const home = this.troupe.marks.find((mark) => mark.participant.id === id)?.home;
    if (!home) throw new Error(`무대에 없는 연사: ${id}`);
    return home;
  }
  drop(id: string, at: Point): void {
    this.troupe.hold(id, at);
    const intent = this.troupe.drop()?.intent;
    if (intent?.kind === "give_floor")
      this.command = toIntervention({ kind: "give_floor", actorId: id });
    if (intent?.kind === "rebut") {
      this.command = toIntervention({ kind: "rebut", actorId: id, opponentId: intent.opponentId });
    }
  }
}

runFeature("twin_002", "behavior/TWIN-002--direct-manipulation.md", () => new Floor(), {
  "연사 {}가 자기 자리에 있다": (floor, id) => floor.enter(id),
  "연사 {}가 빈 바닥에 서 있다": (floor, id) => floor.enter(id, { [id]: EMPTY_FLOOR }),
  "{}를 연단에 놓는다": (floor, id) => floor.drop(id, PODIUM),
  "{}를 {} 위에 놓는다": (floor, id, rival) => floor.drop(id, floor.homeOf(rival)),
  "{}를 빈 바닥에 놓는다": (floor, id) => floor.drop(id, EMPTY_FLOOR),
  "{}를 원래 자리에 놓는다": (floor, id) => floor.drop(id, floor.homeOf(id)),
  "{}를 움직이지 않고 눌렀다 뗀다": (floor) => {
    floor.selected = floor.troupe.drop() === null;
  },
  "{}에게 발언권을 준다": (floor, id) =>
    expect(floor.command).toEqual({ kind: "select_speaker", target_id: id }),
  "{}가 {}에게 반론한다": (floor, id, rival) =>
    expect(floor.command).toEqual({
      kind: "direct_rebuttal",
      target_id: id,
      payload: { opponent_id: rival },
    }),
  "의정 명령을 보내지 않는다": (floor) => expect(floor.command).toBeNull(),
  "{}는 놓은 자리에 선다": (floor, id) => {
    walkToRest(floor.troupe);
    expect(floor.troupe.positionOf(id)).toEqual(EMPTY_FLOOR);
  },
  "{}는 원래 자리로 돌아간다": (floor, id) => {
    // 불려 나온 연사는 할 말을 마치고 다음 사람이 말할 때 돌아간다.
    floor.troupe.spoke(id);
    floor.troupe.spoke("다음 발언자");
    walkToRest(floor.troupe);
    expect(floor.troupe.positionOf(id)).toEqual(floor.homeOf(id));
  },
  "{}의 정보를 연다": (floor) => expect(floor.selected).toBe(true),
});

describe("twin_002: blocking properties", () => {
  const roleArb = fc.constantFrom<ParticipantRole>(
    "keynote_speaker",
    "presenter",
    "guest_panelist",
    "moderator",
  );
  const coordArb = fc.record({
    x: fc.double({ min: -100, max: 600, noNaN: true }),
    y: fc.double({ min: -100, max: 400, noNaN: true }),
  });

  it("resolveDrop returns one valid intent, never rebuts self, and clamps stand coords", async () => {
    await fc.assert(
      fc.property(
        fc.array(roleArb, { minLength: 1, maxLength: 8 }),
        fc.nat(),
        coordArb,
        (roles, actorPick, at) => {
          const participants = roles.map((role, i) => makeParticipant(`p-${i}`, role));
          const marks = assignMarks(participants);
          const actorId = marks[actorPick % marks.length].participant.id;
          const intent = resolveDrop(marks, {}, actorId, at);

          expect(["rebut", "give_floor", "go_home", "stand"]).toContain(intent.kind);
          if (intent.kind === "rebut") {
            expect(intent.opponentId).not.toBe(actorId);
          }
          if (intent.kind === "stand") {
            expect(clampToFloor(intent.at)).toEqual(intent.at);
          }
        },
      ),
    );
  });

  it("stepToward reaches target in finite steps without increasing distance", async () => {
    const floorPoint = fc.record({
      x: fc.double({ min: 0, max: 480, noNaN: true }),
      y: fc.double({ min: 0, max: 270, noNaN: true }),
    });

    await fc.assert(
      fc.property(floorPoint, floorPoint, (from, to) => {
        let cur = from;
        let prevGap = Math.hypot(to.x - cur.x, to.y - cur.y);
        for (let i = 0; i < 600; i += 1) {
          if (cur.x === to.x && cur.y === to.y) break;
          cur = stepToward(cur, to, DT);
          const gap = Math.hypot(to.x - cur.x, to.y - cur.y);
          expect(gap).toBeLessThanOrEqual(prevGap + 1e-9);
          prevGap = gap;
        }
        expect(cur).toEqual(to);
      }),
    );
  });

  it("parsePlacement never throws, returns only valid floor coords, and is idempotent", async () => {
    await fc.assert(
      fc.property(fc.jsonValue(), (raw) => {
        const parsed = parsePlacement(raw);
        for (const pt of Object.values(parsed)) {
          expect(clampToFloor(pt)).toEqual(pt);
        }
        expect(parsePlacement(parsed)).toEqual(parsed);
      }),
    );
  });
});
