import { useEffect, useState } from "react";
import { Icon } from "../ui/Icon";

const COMBO_MS = 1200;

export function UpvoteButton({
  count,
  disabled,
  onUpvote,
}: {
  count: number;
  disabled: boolean;
  onUpvote: () => void;
}) {
  const [combo, setCombo] = useState(0);
  useEffect(() => {
    if (combo === 0) return;
    const timer = window.setTimeout(() => setCombo(0), COMBO_MS);
    return () => window.clearTimeout(timer);
  }, [combo]);
  return (
    <div className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-label={`추천 ${count}`}
        onClick={() => {
          onUpvote();
          setCombo(combo + 1);
        }}
        className="btn h-14 w-12 flex-col gap-0 rounded-2xl px-0"
      >
        <span className="-mb-0.5 rotate-180 text-accent">
          <Icon name="chevron" />
        </span>
        <span className="text-[0.9375rem] font-semibold tabular-nums">{count}</span>
      </button>
      {combo > 0 ? (
        <span
          key={combo}
          aria-hidden="true"
          className="animate-float-off pointer-events-none absolute -top-4 left-1/2 z-10 rounded-full bg-accent px-2 text-xs font-bold whitespace-nowrap text-accent-ink"
        >
          {combo > 1 ? `${combo}연속!` : "+1"}
        </span>
      ) : null}
    </div>
  );
}
