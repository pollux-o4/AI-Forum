import type { CSSProperties } from "react";

/** 이름이 같으면 언제나 같은 색이라, 읽지 않고도 누가 말하는지 알아본다. */
export function hueOf(name: string): number {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 360;
  return (hash * 11) % 360; // 이름이 비슷해도 색은 멀리 떨어진다.
}

export function Avatar({ name }: { name: string }) {
  return (
    <span aria-hidden="true" className="avatar" style={{ "--hue": hueOf(name) } as CSSProperties}>
      {name.slice(0, 1)}
    </span>
  );
}
