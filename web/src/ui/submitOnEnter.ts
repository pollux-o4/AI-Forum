import type { KeyboardEvent } from "react";

/** 여러 줄로 자라는 칸에서도 Enter는 보내기, Shift+Enter는 줄바꿈이다. 한글을 조합하는 중에는 보내지 않는다. */
export function submitOnEnter(event: KeyboardEvent<HTMLTextAreaElement>): void {
  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
  event.preventDefault();
  event.currentTarget.form?.requestSubmit();
}
