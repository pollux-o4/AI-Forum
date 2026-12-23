import type { ReactNode } from "react";
import { Icon } from "./Icon";

/** 더 보고 싶은 사람만 펼치는 내용. */
export function Fold({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-semibold text-muted">
        {title}
        <span className="transition-transform duration-300 ease-soft group-open:rotate-180">
          <Icon name="chevron" size={18} />
        </span>
      </summary>
      <div className="flex flex-col gap-4 pt-1">{children}</div>
    </details>
  );
}
