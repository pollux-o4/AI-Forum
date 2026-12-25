import { useEffect, useRef } from "react";
import { useDraft } from "../useDraft";

interface ComposerProps {
  label: string;
  placeholder: string;
  submitLabel: string;
  /** 적는 것까지 막는다. */
  disabled?: boolean;
  /** 적을 수는 있지만 아직 보낼 수 없다. */
  busy?: boolean;
  autoFocus?: boolean;
  /** 실패를 알리면(false) 적은 글을 남긴다. */
  onSubmit: (value: string) => unknown;
}

/** 한 줄 입력과 보내기. 적기 시작하면 보내기가 켜진다. */
export function Composer(props: ComposerProps) {
  const { disabled = false, busy = false, autoFocus = false } = props;
  const draft = useDraft(props.onSubmit);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);
  return (
    <form
      onSubmit={(event) => (busy ? event.preventDefault() : draft.submit(event))}
      className="composer"
    >
      <input
        ref={input}
        value={draft.value}
        onChange={(event) => draft.setValue(event.target.value)}
        placeholder={props.placeholder}
        aria-label={props.label}
        disabled={disabled}
      />
      <button
        type="submit"
        disabled={disabled || busy || !draft.trimmed}
        className="btn btn-primary"
      >
        {props.submitLabel}
      </button>
    </form>
  );
}
