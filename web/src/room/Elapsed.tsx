import { useEffect, useState } from "react";
import { describeElapsed } from "../protocol/time";

/** 멈춘 것이 아님을 보여 주는 시계. 이 숫자만 매초 다시 그리고, 화면 낭독기에는 읽히지 않는다. */
export function Elapsed({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <span aria-hidden="true" className="shrink-0 text-faint tabular-nums">
      {describeElapsed(since, now)}
    </span>
  );
}
