import type { ReactNode } from "react";
import type { ForumSpace } from "../protocol/home";
import { AppBar } from "../ui/AppBar";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";

interface TopBarProps {
  sessions: readonly ForumSpace[];
  activeSessionId: string | null;
  /** 이번 달 남은 이용량. 서비스의 AI가 없으면 넘기지 않는다. */
  creditsLeft?: number;
  onOpenPlans: () => void;
  syncNotice?: string;
  onSelectSession: (id: string) => void;
  /** 새로 만드는 곳. */
  newHref: string;
  /** 계정으로 가는 길. */
  account?: ReactNode;
}

export function TopBar(props: TopBarProps) {
  const { sessions, creditsLeft } = props;
  return (
    <AppBar
      width="max-w-[1440px]"
      syncNotice={props.syncNotice}
      actions={
        <>
          <button
            type="button"
            onClick={props.onOpenPlans}
            className="btn btn-plain tabular-nums max-sm:hidden"
          >
            {creditsLeft === undefined ? (
              "이용 방법"
            ) : (
              <>
                남은 이용량{" "}
                <span className={creditsLeft === 0 ? "text-alert" : "text-label"}>
                  {creditsLeft}
                </span>
              </>
            )}
          </button>
          <a href={props.newHref} aria-label="새로 시작" className="btn max-sm:w-11 max-sm:px-0">
            <Icon name="plus" size={18} />
            <span className="max-sm:hidden">새로 시작</span>
          </a>
          <span className="contents max-sm:hidden">{props.account}</span>
        </>
      }
    >
      {sessions.length > 0 ? (
        <Select
          label="포럼 고르기"
          options={sessions.map(({ id, title }) => ({ id, label: title }))}
          value={props.activeSessionId ?? ""}
          onChange={props.onSelectSession}
          className="flex-1 bg-transparent px-3 font-semibold tracking-[-0.01em] sm:text-[1.0625rem] lg:max-w-xl"
        />
      ) : null}
    </AppBar>
  );
}
