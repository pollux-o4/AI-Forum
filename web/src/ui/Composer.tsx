import { useEffect, useRef } from "react";
import { useDraft } from "../useDraft";
import { submitOnEnter } from "./submitOnEnter";

interface FieldProps {
  label: string;
  placeholder: string;
  submitLabel: string;
  /** 적는 것까지 막는다. */
  disabled?: boolean;
  /** 적을 수는 있지만 아직 보낼 수 없다. */
  busy?: boolean;
  autoFocus?: boolean;
  maxLength?: number;
}

/** 적는 칸과 보내기. 적은 만큼 자라고, 적기 시작하면 보내기가 켜진다. */
export function ComposerField(props: FieldProps & { draft: ReturnType<typeof useDraft> }) {
  const { draft, disabled = false, busy = false, autoFocus = false } = props;
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);
  return (
    <form
      onSubmit={(event) => (busy ? event.preventDefault() : draft.submit(event))}
      className="composer items-end"
    >
      <textarea
        ref={input}
        rows={1}
        enterKeyHint="send"
        value={draft.value}
        maxLength={props.maxLength}
        onChange={(event) => draft.setValue(event.target.value)}
        onKeyDown={submitOnEnter}
        placeholder={props.placeholder}
        aria-label={props.label}
        disabled={disabled}
        className="scroll-list"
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

/** 실패를 알리면(false) 적은 글을 남긴다. */
export function Composer({
  onSubmit,
  ...field
}: FieldProps & { onSubmit: (value: string) => unknown }) {
  return <ComposerField {...field} draft={useDraft(onSubmit)} />;
}
