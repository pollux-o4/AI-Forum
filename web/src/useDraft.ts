import { type FormEvent, useState } from "react";

export function useDraft(onSubmit: (value: string) => unknown) {
  const [value, setValue] = useState("");
  const trimmed = value.trim();
  /** 보낸 글만 비운다. 실패했거나 기다리는 동안 새로 적은 글은 남긴다. */
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!trimmed) return;
    if ((await onSubmit(trimmed)) === false) return;
    setValue((now) => (now.trim() === trimmed ? "" : now));
  };
  return { value, setValue, trimmed, submit };
}
