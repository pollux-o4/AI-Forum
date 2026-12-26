import type { ReactNode } from "react";
import { Avatar } from "../ui/Avatar";

interface SpeakerProps {
  name: string;
  /** 이름 맞은편의 상태나 걸린 시간. */
  aside?: ReactNode;
  /** 지금 쓰는 중이다. */
  writing?: boolean;
  children: ReactNode;
}

/** 말하는 이의 얼굴과 이름, 그 옆의 말. 답이 와도 같은 자리에서 바뀐다. */
export function Speaker({ name, aside, writing, children }: SpeakerProps) {
  return (
    <div className="flex gap-3">
      <span className={writing ? "animate-breathe" : ""}>
        <Avatar name={name} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1 text-[0.9375rem] leading-relaxed">
        <p className="flex items-baseline justify-between gap-3 text-[0.8125rem] font-semibold">
          <span className="truncate text-muted">{name}</span>
          {aside}
        </p>
        {children}
      </div>
    </div>
  );
}
