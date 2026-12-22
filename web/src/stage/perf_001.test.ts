import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { runFeature } from "../testGherkin";
import { FramePerfMonitor } from "./render/perfMonitor";

describe("perf_001: FramePerfMonitor", () => {
  it("stays in full tier for any constant frame interval in 1..16.7ms", async () => {
    await fc.assert(
      fc.property(fc.double({ min: 1, max: 16.7, noNaN: true }), (intervalMs) => {
        const monitor = new FramePerfMonitor(120);
        for (let i = 0; i < 60; i += 1) {
          monitor.recordFrame(intervalMs);
        }
        expect(monitor.tier).toBe("full");
      }),
    );
  });
});

const feed = (monitor: FramePerfMonitor, ms: string, count: string) => {
  for (let i = 0; i < Number(count); i += 1) monitor.recordFrame(Number(ms));
};
runFeature(
  "perf_001",
  "quality/PERF-001--mobile-pixel-120fps.md",
  () => new FramePerfMonitor(120),
  {
    "화면이 {}ms 간격으로 {}번 그려졌다": feed,
    "화면이 {}ms 간격으로 {}번 그려진다": feed,
    "품질은 {}이다": (monitor, tier) => expect(monitor.tier).toBe(tier),
  },
);
