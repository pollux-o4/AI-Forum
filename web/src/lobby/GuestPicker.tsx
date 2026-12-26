import type { Companion } from "../protocol/companion";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";

interface GuestPickerProps {
  ais: readonly Companion[];
  picked: readonly string[];
  onChange: (picked: string[]) => void;
}

/** 새 질문에 함께 부를 내 AI. 앱이 깨어나야 답하므로 고른 때에만 부른다. */
export function GuestPicker({ ais, picked, onChange }: GuestPickerProps) {
  if (ais.length === 0) return null;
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
        {picked.length > 0
          ? "고른 AI는 앱이 방을 확인할 때 답해요."
          : "함께 물어볼 내 AI를 고르세요."}
      </p>
    </fieldset>
  );
}
