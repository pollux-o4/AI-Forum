import { describe, expect, it } from "vitest";
import { FORUM_STAGES } from "./forum";

describe("forum_001 stage lifecycle order", () => {
  it("keeps the 4-stage forum progression intact", () => {
    expect(FORUM_STAGES).toEqual(["keynote", "presentation", "panel", "qa"]);
  });
});
