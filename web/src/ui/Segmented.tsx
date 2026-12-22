import { type KeyboardEvent, type ReactNode, useRef } from "react";

interface SegmentedProps<Id extends string> {
  label: string;
  options: readonly { id: Id; label: ReactNode }[];
  value: Id;
  onChange: (id: Id) => void;
  disabled?: boolean;
  /** 고르면 바뀌는 화면의 id. 있으면 탭으로 읽힌다. */
  controls?: string;
}

const STEP: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowUp: -1,
  ArrowRight: 1,
  ArrowDown: 1,
};

/** 서넛 중 하나 고르기. 손잡이가 미끄러져 무엇에서 무엇으로 바뀌었는지 보인다. */
export function Segmented<Id extends string>(props: SegmentedProps<Id>) {
  const { options, value, onChange, controls } = props;
  const root = useRef<HTMLDivElement>(null);
  const index = options.findIndex((option) => option.id === value);
  const width = `calc((100% - 0.5rem) / ${options.length})`;

  const onKeyDown = (event: KeyboardEvent) => {
    const step = STEP[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (index + step + options.length) % options.length;
    onChange(options[next].id);
    root.current?.querySelectorAll("button")[next]?.focus();
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: 역할은 tablist 또는 radiogroup으로 늘 정해진다.
    // biome-ignore lint/a11y/useAriaPropsSupportedByRole: 두 역할 모두 aria-label을 받는다.
    <div
      ref={root}
      role={controls ? "tablist" : "radiogroup"}
      aria-label={props.label}
      onKeyDown={onKeyDown}
      className="segmented"
    >
      <span
        aria-hidden="true"
        className="segmented-thumb"
        style={{ width, transform: `translateX(${index * 100}%)` }}
      />
      {options.map((option) => {
        const chosen = option.id === value;
        const state = controls
          ? ({ role: "tab", "aria-selected": chosen, "aria-controls": controls } as const)
          : ({ role: "radio", "aria-checked": chosen } as const);
        return (
          <button
            key={option.id}
            type="button"
            {...state}
            tabIndex={chosen ? 0 : -1}
            disabled={props.disabled}
            onClick={() => onChange(option.id)}
            className="segment"
          >
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
