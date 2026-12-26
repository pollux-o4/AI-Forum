import type { Companion } from "../protocol/companion";
import { describeArrivals } from "../protocol/visits";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";

interface GuestPickerProps {
  ais: readonly Companion[];
  picked: readonly string[];
  now: number;
  /** 이 PC의 AI가 먼저 답한다. */
  led: boolean;
  onChange: (picked: string[]) => void;
}

/** 새 질문에 함께 부를 내 AI. 앱이 깨어나야 답하므로 고른 때에만 부른다. */
export function GuestPicker({ ais, picked, now, led, onChange }: GuestPickerProps) {
  if (ais.length === 0) return null;
  const coming = describeArrivals(
    ais.filter(({ id }) => picked.includes(id)),
    now,
  );
  return (
    <fieldset className="flex w-full flex-wrap items-center justify-center gap-2">
      <legend className="sr-only">함께 부를 내 AI</legend>
      {ais.map(({ id, name }) => {
        const on = picked.includes(id);
        return (
          <button
            key={id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? picked.filter((item) => item !== id) : [...picked, id])}
            className={`btn gap-2 pl-1.5 ${on ? "btn-tint" : "text-muted"}`}
          >
            {on ? (
              <span className="grid h-9 w-9 place-items-center rounded-full bg-accent/20">
                <Icon name="check" size={18} />
              </span>
            ) : (
              <Avatar name={name} />
            )}
            {name}
          </button>
        );
      })}
      <p className="hint w-full">
        {!coming
          ? "함께 물어볼 내 AI를 고르세요."
          : led
            ? `${coming} 의견은 나중에 도착해요.`
            : `${coming} 앱이 확인하러 올 때 답해요.`}
      </p>
    </fieldset>
  );
}
