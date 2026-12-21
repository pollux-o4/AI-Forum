import type { PerfQualityTier, PerfTelemetry } from "../protocol/forum";

const DEFAULT_WINDOW_SIZE = 120;
const MIN_SAMPLES_FOR_DEGRADE = 15;
const GOOD_FRAME_MS = 8.33;
const REDUCED_THRESHOLD_MS = 10.5;
const MINIMAL_THRESHOLD_MS = 20.0;
const DROPPED_FRAME_MS = 16.7;
const DEGRADE_STREAK_REQUIRED = 10;
const RECOVER_STREAK_REQUIRED = 20;

function computePercentile(sorted: readonly number[], ratio: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * ratio) - 1));
  return sorted[index];
}

function roundTo2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * PERF-001: Rolling frame delta monitor with 3-tier automatic low-power fallback.
 * Tracks the last 120 frames and transitions qualityTier without triggering React re-renders.
 */
export class FramePerfMonitor {
  private readonly maxSamples: number;
  private readonly samples: number[] = [];
  private cursor = 0;
  private filled = false;
  private qualityTier: PerfQualityTier = "full";
  private highStreak = 0;
  private criticalStreak = 0;
  private goodStreak = 0;
  private droppedFrames = 0;

  constructor(maxSamples = DEFAULT_WINDOW_SIZE) {
    this.maxSamples = Math.max(16, maxSamples);
  }

  recordFrame(deltaMs: number): void {
    const clamped = Number.isFinite(deltaMs) ? Math.max(0.1, deltaMs) : 16.7;

    if (this.filled) {
      const evicted = this.samples[this.cursor];
      if (evicted > DROPPED_FRAME_MS) {
        this.droppedFrames = Math.max(0, this.droppedFrames - 1);
      }
      this.samples[this.cursor] = clamped;
    } else {
      this.samples.push(clamped);
    }

    if (clamped > DROPPED_FRAME_MS) {
      this.droppedFrames += 1;
    }

    this.cursor = (this.cursor + 1) % this.maxSamples;
    if (this.cursor === 0 && this.samples.length === this.maxSamples) {
      this.filled = true;
    }

    this.updateQualityTier(clamped);
  }

  private updateQualityTier(deltaMs: number): void {
    const sampleCount = this.samples.length;
    if (sampleCount < MIN_SAMPLES_FOR_DEGRADE) {
      this.qualityTier = "full";
      return;
    }

    if (deltaMs > MINIMAL_THRESHOLD_MS) {
      this.criticalStreak += 1;
      this.highStreak += 1;
      this.goodStreak = 0;
    } else if (deltaMs > REDUCED_THRESHOLD_MS) {
      this.highStreak += 1;
      this.criticalStreak = 0;
      this.goodStreak = 0;
    } else if (deltaMs <= GOOD_FRAME_MS) {
      this.goodStreak += 1;
      this.highStreak = 0;
      this.criticalStreak = 0;
    } else {
      this.highStreak = Math.max(0, this.highStreak - 1);
      this.criticalStreak = Math.max(0, this.criticalStreak - 1);
      this.goodStreak = 0;
    }

    if (this.criticalStreak >= DEGRADE_STREAK_REQUIRED) {
      this.qualityTier = "minimal";
      return;
    }

    if (this.highStreak >= DEGRADE_STREAK_REQUIRED && this.qualityTier === "full") {
      this.qualityTier = "reduced";
      return;
    }

    if (this.goodStreak >= RECOVER_STREAK_REQUIRED) {
      if (this.qualityTier === "minimal") {
        this.qualityTier = "reduced";
        this.goodStreak = 0;
      } else if (this.qualityTier === "reduced") {
        this.qualityTier = "full";
        this.goodStreak = 0;
      }
    }
  }

  getTelemetry(): PerfTelemetry {
    if (this.samples.length === 0) {
      return {
        fps: 60,
        p50Ms: 0,
        p95Ms: 0,
        droppedFrames: 0,
        qualityTier: this.qualityTier,
      };
    }

    const sorted = [...this.samples].sort((a, b) => a - b);
    const p50Ms = computePercentile(sorted, 0.5);
    const p95Ms = computePercentile(sorted, 0.95);
    const avgMs = this.samples.reduce((sum, v) => sum + v, 0) / this.samples.length;
    const fps = avgMs > 0 ? Math.min(240, Math.round(1000 / avgMs)) : 0;

    return {
      fps,
      p50Ms: roundTo2(p50Ms),
      p95Ms: roundTo2(p95Ms),
      droppedFrames: this.droppedFrames,
      qualityTier: this.qualityTier,
    };
  }
}
