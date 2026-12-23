import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildSetupPlan, formatSecretsInput, isValidAppName } from "./setup-deploy.mjs";

describe("setup-deploy", () => {
  it("validates Fly app names", () => {
    assert.equal(isValidAppName("ai-forum-a1b2"), true);
    assert.equal(isValidAppName("AI_Forum"), false);
    assert.equal(isValidAppName("-bad"), false);
  });

  it("skips creating resources that already exist", () => {
    assert.deepEqual(
      buildSetupPlan({
        appName: "ai-forum-1234",
        existingApps: ["ai-forum-1234"],
        existingVolumes: ["data"],
      }),
      { createApp: false, createVolume: false },
    );
    assert.deepEqual(
      buildSetupPlan({
        appName: "ai-forum-5678",
        existingApps: [],
        existingVolumes: [],
      }),
      { createApp: true, createVolume: true },
    );
  });

  it("serializes only non-empty secrets for flyctl secrets import", () => {
    assert.equal(
      formatSecretsInput({
        AIFORUM_SUPABASE_URL: " https://example.supabase.co ",
        AIFORUM_SUPABASE_KEY: "anon-key",
        EMPTY: "   ",
      }),
      "AIFORUM_SUPABASE_URL=https://example.supabase.co\nAIFORUM_SUPABASE_KEY=anon-key",
    );
  });
});
