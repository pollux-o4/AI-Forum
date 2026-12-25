import type { ControlMode, SessionStatus, StageEvent } from "../protocol/forum";
import { Icon } from "../ui/Icon";
import { useHeldHeight } from "../ui/useHeldHeight";
import { SpeakerLine } from "./SpeakerLine";

interface StageControlsProps {
  topic: string;
  speakerCount: number;
  event: StageEvent | null;
  speakerName: string;
  /** 지금 발언이 다루는 쟁점. */
  issue?: string;
  replaying: boolean;
  status: SessionStatus;
  mode: ControlMode;
  busy: boolean;
  /** 연사가 다음 발언을 만드는 중인지. */
  speaking: boolean;
  /** 정해진 예시 대본으로 말하는 포럼. */
  scripted: boolean;
  /** 남이 연 포럼을 구경하는 중이라 진행 단추가 없다. */
  watching: boolean;
  /** 결과가 아직 없으면 넘기지 않는다. */
  onOpenResult?: () => void;
  onStart: () => void;
  onNextTurn: () => void;
  onPauseToggle: () => void;
  onModeChange: (mode: ControlMode) => void;
  onExitReplay: () => void;
}

/** 아직 들리는 말이 없을 때, 지금 상태와 앞으로 얻을 것을 알려 준다. */
function waitingText({ status, topic, speakerCount }: StageControlsProps) {
  switch (status) {
    case "draft":
      return {
        title: topic,
        body: `시작하면 연사 ${speakerCount}명이 토론한 뒤 추천안을 정리해요.`,
      };
    case "running":
      return { title: "곧 시작해요", body: "첫 발언을 준비하고 있어요." };
    case "paused":
      return { title: "일시정지했어요", body: "재개하면 계속 진행해요." };
    case "completed":
      return { title: "포럼이 종료됐어요", body: "토론 결과를 확인하세요." };
  }
}

function MainAction(props: StageControlsProps) {
  const { status, busy } = props;
  if (props.replaying) {
    return (
      <button type="button" onClick={props.onExitReplay} className="btn btn-primary flex-1">
        실시간으로 이동
      </button>
    );
  }
  if (status === "draft") {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={props.onStart}
        className="btn btn-primary flex-1"
      >
        <Icon name="play" filled size={16} />
        포럼 시작
      </button>
    );
  }
  if (status === "completed") {
    return (
      <button
        type="button"
        disabled={!props.onOpenResult}
        onClick={props.onOpenResult}
        className="btn btn-primary flex-1"
      >
        <Icon name="document" size={16} />
        토론 결과 보기
      </button>
    );
  }
  // 스스로 이어지는 동안에는 눌러야 할 것처럼 보이지 않게 한다.
  const calm = props.mode === "auto_mode";
  return (
    <button
      type="button"
      disabled={busy || status === "paused"}
      onClick={props.onNextTurn}
      className={`btn flex-1 ${calm ? "" : "btn-primary"}`}
    >
      {props.speaking ? (
        <span className="animate-breathe">발언 준비 중…</span>
      ) : (
        <>
          <Icon name="next" filled size={16} />
          다음 발언
        </>
      )}
    </button>
  );
}

/** 진행 독. 어디까지 내려 읽고 있어도 같은 자리에서 토론을 이어 갈 수 있다. */
function TransportDock(props: StageControlsProps) {
  const { status, mode, busy } = props;
  const isAuto = mode === "auto_mode";
  const ended = status === "completed";
  const paused = status === "paused";
  return (
    <div className="material fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-xl items-center gap-2 rounded-full p-2 lg:static lg:mx-0 lg:w-full lg:max-w-none lg:shrink-0">
      <MainAction {...props} />
      {props.watching || props.replaying || status === "draft" || ended ? null : (
        // 긴 발언을 기다리는 동안에도 언제든 멈출 수 있어야 한다.
        <button
          type="button"
          onClick={props.onPauseToggle}
          aria-label={paused ? "재개" : "일시정지"}
          title={paused ? "재개" : "일시정지"}
          className={`btn btn-icon ${paused ? "btn-primary" : ""}`}
        >
          <Icon name={paused ? "play" : "pause"} filled />
        </button>
      )}
      {props.watching || ended ? null : (
        <span className="flex items-center gap-2 pr-2 pl-1 text-[0.8125rem] font-medium text-label">
          <span id="auto-mode-label">자동 진행</span>
          <button
            type="button"
            role="switch"
            aria-checked={isAuto}
            aria-labelledby="auto-mode-label"
            disabled={busy}
            onClick={() => props.onModeChange(isAuto ? "manual_intervention" : "auto_mode")}
            className="switch"
          />
        </span>
      )}
    </div>
  );
}

/** 지금 들리는 말과 진행 독. */
export function StageControls(props: StageControlsProps) {
  const { event, speakerName, replaying, status } = props;
  const waiting = waitingText(props);
  const speech = useHeldHeight<HTMLDivElement>(event?.id ?? status);
  return (
    <section aria-label="발언과 진행" className="flex min-h-0 flex-col gap-3 lg:flex-1">
      <div
        ref={speech}
        className="scroll-area min-h-[max(6rem,var(--held,0px))] shrink-0 rounded-2xl px-1 lg:min-h-20 lg:shrink lg:flex-1"
        aria-live="polite"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: 넓은 화면에서 긴 발언을 키보드로도 내려 읽을 수 있어야 한다.
        tabIndex={0}
      >
        {event ? (
          <div key={event.id} className="animate-rise">
            <div className="flex items-center justify-between gap-2">
              <SpeakerLine name={speakerName} act={event.speech_act} />
              {replaying ? (
                <span className="text-sm font-medium text-accent">다시 보기</span>
              ) : props.scripted ? (
                <span className="text-sm font-medium text-faint">예시 대본</span>
              ) : null}
            </div>
            {props.issue ? <p className="mt-2 text-sm text-muted">쟁점: {props.issue}</p> : null}
            <p className="mt-2.5 text-[1.0625rem] leading-[1.7] text-label">{event.body}</p>
          </div>
        ) : (
          <div>
            <p className="text-xl font-semibold tracking-[-0.015em]">{waiting.title}</p>
            <p className="mt-1 text-[0.9375rem] text-muted">{waiting.body}</p>
          </div>
        )}
      </div>
      {props.watching && !replaying && status !== "completed" ? (
        <p className="px-1 text-sm text-muted">관람 중이에요. 진행은 개설자만 할 수 있어요.</p>
      ) : (
        <TransportDock {...props} />
      )}
    </section>
  );
}
