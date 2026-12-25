import { type ReactNode, useState } from "react";
import { Icon } from "./Icon";

interface FoldProps {
  title: string;
  /** 글 사이가 아니라 묶음 하나로 놓을 때. */
  card?: boolean;
  children: ReactNode;
}

/** 더 보고 싶은 사람만 펼치는 내용. 펼치기 전에는 만들지 않는다. */
export function Fold({ title, card, children }: FoldProps) {
  const [opened, setOpened] = useState(false);
  return (
    <details
      className={`group ${card ? "rounded-3xl bg-fill px-5 py-2" : ""}`}
      onToggle={() => setOpened(true)}
    >
      <summary
        className={`flex min-h-11 cursor-pointer list-none items-center gap-1 ${card ? "title justify-between" : "text-sm font-semibold text-muted"}`}
      >
        {title}
        <span className="text-faint transition-transform duration-300 ease-soft group-open:rotate-180">
          <Icon name="chevron" size={18} />
        </span>
      </summary>
      {opened ? (
        <div className={`flex flex-col ${card ? "gap-5 pt-2 pb-3" : "gap-4 pt-1"}`}>{children}</div>
      ) : null}
    </details>
  );
}
