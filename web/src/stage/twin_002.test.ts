import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Participant, ParticipantRole } from "../protocol/forum";
import { toIntervention } from "../useForumSession";
import {
  assignMarks,
  clampToFloor,
  type DropIntent,
  PODIUM,
  parsePlacement,
  resolveDrop,
  stepToward,
} from "./cast/blocking";
import { Troupe } from "./cast/troupe";

interface Scenario {
  name: string;
  steps: string[];
}

function parseGherkinScenarios(specPath: string): Scenario[] {
  const md = readFileSync(specPath, "utf-8");
  const match = md.match(/```gherkin\r?\n([\s\S]*?)```/);
  if (!match) return [];
  const scenarios: Scenario[] = [];
  let current: Scenario | null = null;
  for (const rawLine of match[1].split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith("Scenario:")) {
      current = { name: line.slice("Scenario:".length).trim(), steps: [] };
      scenarios.push(current);
    } else if (current && /^(Given|When|Then|And)\s+/.test(line)) {
      current.steps.push(line.replace(/^(Given|When|Then|And)\s+/, ""));
    }
  }
  return scenarios;
}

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

describe("twin_002: gherkin scenarios from TWIN-002 spec", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const specPath = resolve(here, "../../../specs/behavior/TWIN-002--direct-manipulation.md");
  const scenarios = parseGherkinScenarios(specPath);

  it("loads at least one gherkin scenario", () => {
    expect(scenarios.length).toBeGreaterThan(0);
  });

  for (const scenario of scenarios) {
    it(scenario.name, () => {
      const troupe = new Troupe();
      const participants: Participant[] = [];
      let lastDrop: { id: string; intent: DropIntent } | null = null;
      let lastCommand: ReturnType<typeof toIntervention> | null = null;
      let spokenActor: string | null = null;

      const definitions: readonly [RegExp, (m: RegExpMatchArray) => void][] = [
        [
          /^연사 "(.+)"가 자기 자리에 있다$/,
          (m) => {
            participants.push(makeParticipant(m[1]));
            troupe.recast(participants, {});
          },
        ],
        [
          /^연사 "(.+)"가 빈 바닥에 서 있다$/,
          (m) => {
            participants.push(makeParticipant(m[1]));
            troupe.recast(participants, { [m[1]]: EMPTY_FLOOR });
          },
        ],
        [
          /^"(.+)"를 연단에 놓는다$/,
          (m) => {
            troupe.hold(m[1], PODIUM);
            lastDrop = troupe.drop();
            if (lastDrop?.intent.kind === "give_floor") {
              lastCommand = toIntervention({ kind: "give_floor", actorId: lastDrop.id });
            }
          },
        ],
        [
          /^"(.+)"를 "(.+)" 위에 놓는다$/,
          (m) => {
            const target = troupe.positionOf(m[2]);
            expect(target).not.toBeNull();
            troupe.hold(m[1], target ?? PODIUM);
            lastDrop = troupe.drop();
            if (lastDrop?.intent.kind === "rebut") {
              lastCommand = toIntervention({
                kind: "rebut",
                actorId: lastDrop.id,
                opponentId: lastDrop.intent.opponentId,
              });
            }
          },
        ],
        [
          /^"(.+)"를 빈 바닥에 놓는다$/,
          (m) => {
            troupe.hold(m[1], EMPTY_FLOOR);
            lastDrop = troupe.drop();
          },
        ],
        [
          /^"(.+)"를 원래 자리에 놓는다$/,
          (m) => {
            const mark = troupe.marks.find((item) => item.participant.id === m[1]);
            expect(mark).toBeDefined();
            troupe.hold(m[1], mark?.home ?? PODIUM);
            lastDrop = troupe.drop();
          },
        ],
        [
          /^"(.+)"를 움직이지 않고 눌렀다 뗀다$/,
          () => {
            // 살짝 누르면 hold()를 하지 않으므로 drop()은 null
            lastDrop = troupe.drop();
          },
        ],
        [
          /^"(.+)"에게 발언권을 준다$/,
          (m) => {
            expect(lastCommand).toEqual({ kind: "select_speaker", target_id: m[1] });
            troupe.spoke(m[1]);
            spokenActor = m[1];
          },
        ],
        [
          /^"(.+)"가 "(.+)"에게 반론한다$/,
          (m) => {
            expect(lastCommand).toEqual({
              kind: "direct_rebuttal",
              target_id: m[1],
              payload: { opponent_id: m[2] },
            });
            troupe.spoke(m[1]);
            spokenActor = m[1];
          },
        ],
        [
          /^의정 명령을 보내지 않는다$/,
          () => {
            expect(lastCommand).toBeNull();
          },
        ],
        [
          /^"(.+)"는 놓은 자리에 선다$/,
          (m) => {
            walkToRest(troupe);
            expect(troupe.positionOf(m[1])).toEqual(clampToFloor(EMPTY_FLOOR));
          },
        ],
        [
          /^"(.+)"는 원래 자리로 돌아간다$/,
          (m) => {
            if (spokenActor === m[1]) {
              troupe.spoke("__other__");
            }
            walkToRest(troupe);
            const home = troupe.marks.find((item) => item.participant.id === m[1])?.home;
            expect(troupe.positionOf(m[1])).toEqual(home);
          },
        ],
        [
          /^"(.+)"의 정보를 연다$/,
          () => {
            expect(lastDrop).toBeNull();
          },
        ],
      ];

      for (const step of scenario.steps) {
        const hit = definitions.find(([pattern]) => pattern.test(step));
        expect(hit, `미정의 거킨 단계: "${step}"`).toBeDefined();
        if (hit) hit[1](step.match(hit[0]) as RegExpMatchArray);
      }
    });
  }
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

  it("resolveDrop returns one valid intent, never rebuts self, and clamps stand coords", () => {
    fc.assert(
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

  it("stepToward reaches target in finite steps without increasing distance", () => {
    const floorPoint = fc.record({
      x: fc.double({ min: 0, max: 480, noNaN: true }),
      y: fc.double({ min: 0, max: 270, noNaN: true }),
    });

    fc.assert(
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

  it("parsePlacement never throws, returns only valid floor coords, and is idempotent", () => {
    fc.assert(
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
