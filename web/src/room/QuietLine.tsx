import type { ReactNode } from "react";

/** 하던 일을 막지 않는 한 줄 안내와 할 수 있는 일 하나. */
export function QuietLine({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-fill py-1 pr-1 pl-4 text-[0.8125rem] leading-relaxed text-muted">
      {text}
      {children}
    </div>
  );
}
