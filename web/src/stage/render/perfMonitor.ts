import type { PerfQualityTier, PerfTelemetry } from "../../protocol/forum";

/** 화면이 60Hz여도 정상으로 보는 기준 간격. 이보다 느린 주사율은 60Hz 기준으로 판정한다. */
const SLOWEST_REFRESH_MS = 16.7;
const REDUCED_RATIO = 1.26;
const MINIMAL_RATIO = 2.4;
const WARMUP_FRAMES = 15;
const DEGRADE_STREAK = 10;
const RECOVER_STREAK = 20;
const CALIBRATE_EVERY = 30;

const percentile = (sorted: readonly number[], ratio: number) =>
  sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * ratio) - 1))] ?? 0;
const round2 = (value: number) => Math.round(value * 100) / 100;

/**
 * PERF-001: 최근 프레임 간격으로 품질 단계를 정한다.
 * 절대 시간이 아니라 화면 주사율 대비 비율로 판정하므로 60Hz와 120Hz 모두 최고 품질에 도달한다.
 */
export class FramePerfMonitor {
  private readonly samples: number[] = [];
  private frame = 0;
  private refreshMs = SLOWEST_REFRESH_MS;
  private slowStreak = 0;
  private criticalStreak = 0;
  private goodStreak = 0;
  private current: PerfQualityTier = "full";

  constructor(private readonly windowSize = 120) {}

  get tier(): PerfQualityTier {
    return this.current;
  }

  recordFrame(deltaMs: number): void {
    const delta = Number.isFinite(deltaMs) ? Math.max(0.1, deltaMs) : SLOWEST_REFRESH_MS;
    this.samples[this.frame % this.windowSize] = delta;
    this.frame += 1;
    if (this.frame === WARMUP_FRAMES || this.frame % CALIBRATE_EVERY === 0) this.calibrate();
    if (this.frame >= WARMUP_FRAMES) this.judge(delta / this.refreshMs);
  }

  getTelemetry(): PerfTelemetry {
    const sorted = [...this.samples].sort((a, b) => a - b);
    const mean = sorted.reduce((sum, v) => sum + v, 0) / Math.max(1, sorted.length);
    return {
      fps: mean > 0 ? Math.min(240, Math.round(1000 / mean)) : 60,
      p50Ms: round2(percentile(sorted, 0.5)),
      p95Ms: round2(percentile(sorted, 0.95)),
      droppedFrames: sorted.filter((v) => v > this.refreshMs * 1.5).length,
      qualityTier: this.current,
    };
  }

  /** 가장 빠른 축의 간격을 이 화면의 주사율로 본다. */
  private calibrate(): void {
    const sorted = [...this.samples].sort((a, b) => a - b);
    this.refreshMs = Math.min(SLOWEST_REFRESH_MS, percentile(sorted, 0.1));
  }

  private judge(ratio: number): void {
    const slow = ratio > REDUCED_RATIO;
    this.criticalStreak = ratio > MINIMAL_RATIO ? this.criticalStreak + 1 : 0;
    this.slowStreak = slow ? this.slowStreak + 1 : Math.max(0, this.slowStreak - 1);
    this.goodStreak = slow ? 0 : this.goodStreak + 1;

    if (this.criticalStreak >= DEGRADE_STREAK) this.current = "minimal";
    else if (this.slowStreak >= DEGRADE_STREAK && this.current === "full") this.current = "reduced";
    else if (this.goodStreak >= RECOVER_STREAK && this.current !== "full") {
      this.current = this.current === "minimal" ? "reduced" : "full";
      this.goodStreak = 0;
    }
  }
}
