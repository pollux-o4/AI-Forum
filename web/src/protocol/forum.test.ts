import { describe, expect, it } from "vitest";
import { DEFAULT_BLUEPRINT, FORUM_STAGES } from "./forum";

describe("forum_001 & forum_003 default blueprint contract", () => {
  it("keeps the 4-stage forum progression and distinct stage purposes intact", () => {
    expect(FORUM_STAGES).toEqual(["keynote", "presentation", "panel", "qa"]);
    expect(DEFAULT_BLUEPRINT.map((item) => item.stage)).toEqual(FORUM_STAGES);
    expect(DEFAULT_BLUEPRINT.every((item) => item.purpose.length > 0)).toBe(true);
  });
});
