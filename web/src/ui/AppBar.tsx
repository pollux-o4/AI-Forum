import type { ReactNode } from "react";

interface AppBarProps {
  /** 지금 있는 곳. 넘기지 않으면 서비스 이름을 보인다. */
  children?: ReactNode;
  /** 오른쪽의 할 일. 가장 중요한 것을 끝에 둔다. */
  actions?: ReactNode;
  /** 연결이 평소와 다를 때만 알린다. */
  syncNotice?: string;
  /** 화면의 본문과 같은 너비. */
  width: string;
}

/** 모든 화면의 머리글. 로고는 언제나 로비로 간다. */
export function AppBar({ children, actions, syncNotice, width }: AppBarProps) {
  return (
    <header className="top-bar sticky top-0 z-30">
      <div
        className={`mx-auto flex h-[var(--bar-height)] items-center gap-2 px-4 pb-2 sm:px-6 ${width}`}
      >
        <a href="/" aria-label="AI-Forum 로비" className="logo">
          <img src="/icon.svg" alt="" width={36} height={36} />
        </a>
        <div className="flex min-w-0 flex-1 items-center">
          {children ?? (
            <span className="max-[22rem]:hidden text-[1.0625rem] font-bold tracking-[-0.02em]">
              AI-Forum
            </span>
          )}
        </div>
        {syncNotice ? (
          <span role="status" className="flex items-center gap-2 text-[0.8125rem] text-muted">
            <span className="animate-breathe h-2 w-2 shrink-0 rounded-full bg-accent" />
            <span className="max-sm:sr-only">{syncNotice}</span>
          </span>
        ) : null}
        {actions}
      </div>
    </header>
  );
}
