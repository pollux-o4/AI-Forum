import { type FormEvent, useState } from "react";

export function useDraft(onSubmit: (value: string) => void) {
  const [value, setValue] = useState("");
  const trimmed = value.trim();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!trimmed) return;
    onSubmit(trimmed);
    setValue("");
  };
  return { value, setValue, trimmed, submit };
}
