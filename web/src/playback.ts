// 서버의 진행 방식과 일시정지를 화면의 재생·멈춤 하나로 옮긴다 (TWIN-003).
import type { ControlMode, ForumSession } from "./protocol/forum";

type Progress = Pick<ForumSession, "status" | "control_mode">;
export type PlaybackStep = { mode: ControlMode } | { signal: "pause" | "resume" };

export const isPlaying = ({ status, control_mode }: Progress) =>
  status === "running" && control_mode === "auto_mode";

/** 방식을 먼저 바꾼다. 재개부터 하면 그 사이 서버가 이전 방식으로 움직인다. */
function toward({ status, control_mode }: Progress, mode: ControlMode): PlaybackStep[] {
  const steps: PlaybackStep[] = control_mode === mode ? [] : [{ mode }];
  return status === "paused" ? [...steps, { signal: "resume" }] : steps;
}

export const toPlay = (now: Progress) => toward(now, "auto_mode");
export const toStop = (now: Progress): PlaybackStep[] =>
  isPlaying(now) ? [{ signal: "pause" }] : [];
/** 멈춘 채로 한 사람만 말하게 하려면. 재생 중이면 바꿀 것이 없다. */
export const toSpeakOnce = (now: Progress) =>
  isPlaying(now) ? [] : toward(now, "manual_intervention");
