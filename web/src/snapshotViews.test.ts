import * as fc from "fast-check";
import { expect, it } from "vitest";
import type { ForumSession, SessionStatus, StageEvent } from "./protocol/forum";
import { shownPhase } from "./snapshotViews";

const PHASES = ["개회", "발표", "토론", "질의응답"].map((id) => ({ id }));
const forum = (status: SessionStatus, server: number) =>
  ({
    status,
    current_phase_index: server,
    blueprint: { phases: PHASES },
  }) as unknown as ForumSession;
const speech = (at: number) => ({ phase_id: PHASES[at].id }) as StageEvent;
const place = fc.nat({ max: PHASES.length - 1 });

// 서버는 말을 마치자마자 다음 단계로 넘어가, 단계 막대가 들리는 말보다 앞서던 일이 있었다.
it("twin_003 단계 막대는 서버가 어디에 있든 들리는 말을 따른다", () => {
  fc.assert(
    fc.property(place, place, fc.constantFrom("running", "paused"), (server, spoken, status) => {
      expect(shownPhase(forum(status, server), speech(spoken), false)).toBe(spoken);
    }),
  );
  expect(shownPhase(forum("draft", 0), null, false)).toBe(-1);
  expect(shownPhase(forum("completed", 3), speech(3), false)).toBe(PHASES.length);
  expect(shownPhase(forum("completed", 3), speech(1), true)).toBe(1);
});
