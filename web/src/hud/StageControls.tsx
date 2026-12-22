import type { ControlMode, SessionStatus, StageEvent } from "../protocol/forum";
import { SPEECH_ACT_LABELS } from "../protocol/labels";

interface StageControlsProps {
  event: StageEvent | null;
  speakerName: string;
  replaying: boolean;
  status: SessionStatus;
  mode: ControlMode;
  busy: boolean;
  /** 연사가 다음 발언을 만드는 중인지. */
  speaking: boolean;
  onStart: () => void;
  onNextTurn: () => void;
  onPauseToggle: () => void;
  onModeChange: (mode: ControlMode) => void;
  onExitReplay: () => void;
}

const WAITING: Record<SessionStatus, string> = {
  draft: "준비가 끝났습니다. 포럼을 시작해 보세요.",
  running: "곧 첫 발언이 시작됩니다.",
  paused: "잠시 멈췄습니다.",
  completed: "포럼이 끝났습니다. 회의록에서 결과를 볼 수 있습니다.",
};

/** 자막과 진행 버튼. 가장 자주 쓰는 동작을 무대 바로 아래 한 줄에 모은다. */
export function StageControls(props: StageControlsProps) {
  const { event, speakerName, replaying, status, mode, busy } = props;
  const isAuto = mode === "auto_mode";
  const ended = status === "completed";

  return (
    <section aria-label="발언과 진행" className="panel flex flex-col gap-3">
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: 긴 발언을 키보드로도 내려 읽을 수 있어야 한다. */}
      <div className="h-24 overflow-y-auto" aria-live="polite" tabIndex={0}>
        {event ? (
          <>
            <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-white">
              {speakerName}
              <span className="chip">{SPEECH_ACT_LABELS[event.speech_act]}</span>
            </p>
            <p className="mt-1 text-sm leading-relaxed text-slate-200">{event.body}</p>
          </>
        ) : (
          <p className="text-sm text-slate-300">{WAITING[status]}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {replaying ? (
          <button type="button" onClick={props.onExitReplay} className="btn btn-primary flex-1">
            실시간으로 돌아가기
          </button>
        ) : status === "draft" ? (
          <button
            type="button"
            disabled={busy}
            onClick={props.onStart}
            className="btn btn-primary flex-1"
          >
            포럼 시작
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={busy || ended || status === "paused"}
              onClick={props.onNextTurn}
              className="btn btn-primary flex-1"
            >
              {ended ? "포럼 종료됨" : props.speaking ? "발언 준비 중…" : "다음 발언"}
            </button>
            {ended ? null : (
              // 긴 발언을 기다리는 동안에도 언제든 멈출 수 있어야 한다.
              <button type="button" onClick={props.onPauseToggle} className="btn w-20">
                {status === "paused" ? "재개" : "일시정지"}
              </button>
            )}
          </>
        )}
        <span className="flex min-h-9 items-center gap-2 pl-1 text-xs text-slate-300">
          <span id="auto-mode-label">자동 진행</span>
          <button
            type="button"
            role="switch"
            aria-checked={isAuto}
            aria-labelledby="auto-mode-label"
            disabled={busy || ended}
            onClick={() => props.onModeChange(isAuto ? "manual_intervention" : "auto_mode")}
            className="switch"
          />
        </span>
      </div>
    </section>
  );
}
