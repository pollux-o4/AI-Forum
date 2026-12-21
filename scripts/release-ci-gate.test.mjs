import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { decideGate, FULL_CHECK } from "./release-ci-gate.mjs";

describe("release-ci-gate", () => {
  it("passes only when tree matches and github-actions full check succeeded", () => {
    const ok = decideGate({
      releaseTree: "tree-1",
      pr: { number: 7 },
      prHeadTree: "tree-1",
      checkRuns: [{ name: FULL_CHECK, app: { slug: "github-actions" }, conclusion: "success" }],
    });
    assert.equal(ok.passed, true);

    const mismatched = decideGate({
      releaseTree: "tree-1",
      pr: { number: 7 },
      prHeadTree: "tree-2",
      checkRuns: [{ name: FULL_CHECK, app: { slug: "github-actions" }, conclusion: "success" }],
    });
    assert.equal(mismatched.passed, false);
  });

  it("matches the full job name declared in ci.yml", () => {
    const ci = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
    assert.match(ci, new RegExp(`name:\\s*${FULL_CHECK}`));
  });
});
