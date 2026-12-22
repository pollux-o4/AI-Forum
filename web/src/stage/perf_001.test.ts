import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { FramePerfMonitor } from "./render/perfMonitor";

describe("perf_001: FramePerfMonitor", () => {
  it("stays in full tier for any constant frame interval in 1..16.7ms", () => {
    fc.assert(
      fc.property(fc.double({ min: 1, max: 16.7, noNaN: true }), (intervalMs) => {
        const monitor = new FramePerfMonitor(120);
        for (let i = 0; i < 60; i += 1) {
          monitor.recordFrame(intervalMs);
        }
        expect(monitor.tier).toBe("full");
      }),
    );
  });

  it("degrades from full to reduced/minimal under load and recovers", () => {
    const monitor = new FramePerfMonitor(120);
    const feed = (ms: number, count: number) => {
      for (let i = 0; i < count; i += 1) monitor.recordFrame(ms);
    };

    feed(8.33, 30);
    expect(monitor.tier).toBe("full");

    feed(12.5, 25);
    expect(monitor.tier).toBe("reduced");

    feed(50, 25);
    expect(monitor.tier).toBe("minimal");

    feed(8.33, 25);
    expect(monitor.tier).toBe("reduced");

    feed(8.33, 25);
    expect(monitor.tier).toBe("full");
  });
});
