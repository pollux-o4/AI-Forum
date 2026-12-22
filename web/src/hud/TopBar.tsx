import type { ForumSession } from "../protocol/forum";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";

interface TopBarProps {
  sessions: readonly ForumSession[];
  activeSessionId: string | null;
  /** 이번 달 남은 이용량. 서비스의 AI가 없으면 넘기지 않는다. */
  creditsLeft?: number;
  onOpenPlans: () => void;
  /** 연결이 평소와 다를 때만 알린다. */
  syncNotice?: string;
  onSelectSession: (id: string) => void;
  /** 회의록이 아직 없으면 넘기지 않는다. */
  onOpenProceedings?: () => void;
  onOpenCreator: () => void;
  /** 곧 누를 것 같을 때 창을 미리 받아 둔다. */
  onApproachCreator: () => void;
}

export function TopBar(props: TopBarProps) {
  const { sessions, syncNotice, onOpenProceedings, onApproachCreator } = props;
  const choosable = sessions.length > 0;
  return (
    <header className="top-bar sticky top-0 z-30">
      <div className="mx-auto flex h-[var(--bar-height)] max-w-[1440px] items-center gap-2 px-4 pb-2 sm:gap-3 sm:px-6">
        <img src="/icon.svg" alt="AI-Forum" className="h-9 w-9 shrink-0 rounded-[0.625rem]" />
        {choosable ? (
          <Select
            label="포럼 고르기"
            options={sessions.map(({ id, topic }) => ({ id, label: topic }))}
            value={props.activeSessionId ?? ""}
            onChange={props.onSelectSession}
            className="flex-1 bg-transparent px-3 font-semibold tracking-[-0.01em] sm:text-[1.0625rem] lg:max-w-xl"
          />
        ) : null}
        <span className={`flex-1 ${choosable ? "max-lg:hidden" : ""}`} />
        {syncNotice ? (
          <span role="status" className="flex items-center gap-2 text-[0.8125rem] text-muted">
            <span className="animate-breathe h-2 w-2 shrink-0 rounded-full bg-accent" />
            <span className="max-sm:sr-only">{syncNotice}</span>
          </span>
        ) : null}
        <button
          type="button"
          onClick={props.onOpenPlans}
          aria-label={
            props.creditsLeft === undefined ? "이용 방법" : `남은 이용량 ${props.creditsLeft}`
          }
          className="btn btn-plain tabular-nums"
        >
          {props.creditsLeft === undefined ? (
            "이용 방법"
          ) : (
            <>
              <span>
                <span className="max-sm:hidden">남은 </span>이용량
              </span>{" "}
              <span className={props.creditsLeft === 0 ? "text-alert" : "text-label"}>
                {props.creditsLeft}
              </span>
            </>
          )}
        </button>
        {onOpenProceedings ? (
          <button
            type="button"
            aria-label="회의록"
            onClick={onOpenProceedings}
            className="btn btn-tint max-sm:w-11 max-sm:px-0"
          >
            <Icon name="document" size={18} />
            <span className="max-sm:hidden">회의록</span>
          </button>
        ) : null}
        <button
          type="button"
          aria-label="새로 시작"
          onPointerEnter={onApproachCreator}
          onFocus={onApproachCreator}
          onClick={props.onOpenCreator}
          className="btn max-sm:w-11 max-sm:px-0"
        >
          <Icon name="plus" size={18} />
          <span className="max-sm:hidden">새로 시작</span>
        </button>
      </div>
    </header>
  );
}
