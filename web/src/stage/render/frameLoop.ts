// 화면에 보일 때만 도는 프레임 고리. 간격을 재서 품질 단계를 정하고, 그릴 일이 없으면 건너뛴다(PERF-001).
import type { PerfQualityTier, PerfTelemetry } from "../../protocol/forum";
import { FramePerfMonitor } from "./perfMonitor";

const TELEMETRY_INTERVAL_MS = 500;
const MAX_STEP_S = 0.05;
/** 이보다 길게 비면 탭을 떠났던 것으로 보고 느린 프레임으로 세지 않는다. */
const AWAY_MS = 500;
const STILL_REFRESH_MS = 500;

interface FrameTasks {
  advance(dt: number): void;
  draw(): void;
  /** 정지 화면 설정에서도 다시 그려야 하는 효과가 남았는지. */
  isBusy(): boolean;
}

export class FrameLoop {
  private readonly monitor = new FramePerfMonitor();
  private readonly visibility: IntersectionObserver;
  private lastFrameAt = 0;
  private lastTelemetryAt = 0;
  private lastDrawAt = 0;
  private raf = 0;
  private dirty = true;

  constructor(
    host: HTMLElement,
    private readonly still: boolean,
    private readonly tasks: FrameTasks,
  ) {
    this.visibility = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) this.resume();
      else this.pause();
    });
    this.visibility.observe(host);
  }

  get tier(): PerfQualityTier {
    return this.monitor.tier;
  }

  invalidate(): void {
    this.dirty = true;
  }

  destroy(): void {
    this.pause();
    this.visibility.disconnect();
  }

  private resume(): void {
    if (this.raf) return;
    this.lastFrameAt = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  private pause(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private readonly tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    const delta = this.lastFrameAt ? now - this.lastFrameAt : 0;
    this.lastFrameAt = now;
    if (delta > 0 && delta < AWAY_MS) this.monitor.recordFrame(delta);
    if (now - this.lastTelemetryAt >= TELEMETRY_INTERVAL_MS) {
      this.lastTelemetryAt = now;
      const target = window as { __AIFORUM_PERF__?: PerfTelemetry };
      target.__AIFORUM_PERF__ = this.monitor.getTelemetry();
    }
    const wasBusy = this.tasks.isBusy();
    this.tasks.advance(Math.min(MAX_STEP_S, delta / 1000));
    const fresh = now - this.lastDrawAt < STILL_REFRESH_MS;
    if (this.still && !this.dirty && !wasBusy && fresh) return;
    this.dirty = false;
    this.lastDrawAt = now;
    this.tasks.draw();
  };
}
