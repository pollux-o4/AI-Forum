import type { DecisionOption, SessionStatus, StageEvent } from "../protocol/forum";
import { Icon } from "../ui/Icon";
import { useHeldHeight } from "../ui/useHeldHeight";
import { SpeakerLine } from "./SpeakerLine";

interface StageControlsProps {
  topic: string;
  event: StageEvent | null;
  speakerName: string;
  /** 어떤 관점의 연사인지. */
  view?: string;
  /** 지금 발언이 다루는 쟁점. */
  issue?: string;
  /** 끝난 뒤의 추천안. */
  pick?: Pick<DecisionOption, "title" | "summary">;
  replaying: boolean;
  status: SessionStatus;
  playing: boolean;
  busy: boolean;
  /** 연사가 다음 발언을 만드는 중인지. */
  speaking: boolean;
  /** 정해진 예시 대본으로 말하는 포럼. */
  scripted: boolean;
  /** 남이 연 포럼을 구경하는 중이라 진행 단추가 없다. */
  watching: boolean;
  /** 시작하면 쓰는 이용량. 쓰지 않으면 넘기지 않는다. */
  cost?: string;
  /** 결과가 아직 없으면 넘기지 않는다. */
  onOpenResult?: () => void;
  onStart: () => void;
  onNextTurn: () => void;
  onPlay: () => void;
  onPause: () => void;
  onExitReplay: () => void;
}

/** 들리는 말이 없을 때 그 자리에 놓을 것. 끝났으면 추천안이 먼저다. */
function standing({ status, topic, pick, cost }: StageControlsProps) {
  switch (status) {
    case "draft":
      return { title: topic, body: cost ?? "시작하면 연사들이 토론하고 추천안을 정리해요." };
    case "running":
      return { title: "곧 시작해요", body: "첫 발언을 준비하고 있어요." };
    case "paused":
      return { title: "일시정지했어요", body: "재생하면 이어서 진행해요." };
    case "completed":
      return pick
        ? { eyebrow: "추천안", title: pick.title, body: pick.summary }
        : { title: "토론이 끝났어요", body: "요약에서 정리된 쟁점을 확인하세요." };
  }
}

/** 진행 독. 어디까지 내려 읽고 있어도 같은 자리에서 토론을 이어 갈 수 있다. */
function TransportDock(props: StageControlsProps) {
  const { status, playing, busy } = props;
  const [label, icon, run, blocked] = props.replaying
    ? (["실시간으로 이동", "next", props.onExitReplay, false] as const)
    : status === "draft"
      ? (["포럼 시작", "play", props.onStart, busy] as const)
      : status === "completed"
        ? (["결과 자세히 보기", "document", props.onOpenResult, !props.onOpenResult] as const)
        : playing
          ? // 긴 발언을 기다리는 동안에도 언제든 멈출 수 있어야 한다.
            (["일시정지", "pause", props.onPause, false] as const)
          : (["재생", "play", props.onPlay, false] as const);
  const live = !props.replaying && status !== "draft" && status !== "completed";
  return (
    <div className="material fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-xl items-center gap-2 rounded-full p-2 lg:static lg:mx-0 lg:w-full lg:max-w-none lg:shrink-0">
      <button
        type="button"
        disabled={blocked}
        onClick={run}
        className={`btn flex-1 ${live && playing ? "" : "btn-primary"}`}
      >
        <Icon name={icon} filled={icon !== "document"} size={16} />
        {label}
      </button>
      {live ? (
        <button type="button" disabled={busy} onClick={props.onNextTurn} className="btn flex-1">
          {props.speaking ? (
            <span className="animate-breathe">발언 준비 중…</span>
          ) : (
            <>
              <Icon name="next" filled size={16} />
              다음 발언
            </>
          )}
        </button>
      ) : null}
    </div>
  );
}

/** 지금 들리는 말과 진행 독. 끝나면 마지막 말 대신 추천안이 선다. */
export function StageControls(props: StageControlsProps) {
  const { replaying, status, speakerName } = props;
  const event = status === "completed" && !replaying ? null : props.event;
  const { eyebrow, title, body } = { eyebrow: undefined, ...standing(props) };
  const speech = useHeldHeight<HTMLDivElement>(event?.id ?? status);
  const scripted = props.scripted ? (
    <span className="text-sm font-medium text-faint">예시 대본</span>
  ) : null;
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
              <SpeakerLine name={speakerName} view={props.view} act={event.speech_act} />
              {replaying ? (
                <span className="text-sm font-medium text-accent">다시 보기</span>
              ) : (
                scripted
              )}
            </div>
            {props.issue ? <p className="mt-2 text-sm text-muted">쟁점: {props.issue}</p> : null}
            <p className="mt-2.5 text-[1.0625rem] leading-[1.7] text-label">{event.body}</p>
          </div>
        ) : (
          <div key={status} className="animate-rise">
            {eyebrow ? (
              <p className="mb-1 flex items-center justify-between gap-2 text-sm font-semibold text-accent">
                {eyebrow}
                {scripted}
              </p>
            ) : null}
            <p className="text-xl leading-snug font-bold tracking-[-0.02em]">{title}</p>
            <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-muted">{body}</p>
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
