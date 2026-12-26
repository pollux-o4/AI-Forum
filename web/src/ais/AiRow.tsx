import { Avatar } from "../ui/Avatar";

interface AiRowProps {
  name: string;
  /** 고르기 전에 알아야 할 한 줄. */
  note?: string;
  disabled?: boolean;
  onPick: () => void;
}

/** 고를 수 있는 AI 하나. 어디서 고르든 같은 모양이다. */
export function AiRow({ name, note, disabled, onPick }: AiRowProps) {
  return (
    <li>
      <button
        type="button"
        disabled={disabled}
        onClick={onPick}
        className="choice flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left text-base font-semibold"
      >
        <Avatar name={name} />
        <span className="min-w-0">
          <span className="block truncate">{name}</span>
          {note ? <span className="block text-sm font-normal text-muted">{note}</span> : null}
        </span>
      </button>
    </li>
  );
}
