import { type RefObject, useLayoutEffect, useRef } from "react";

/**
 * 첫 자식이 차지했던 가장 큰 높이를 --held로 남긴다.
 * 내용이 저절로 바뀌는 자리에 쓰면, 짧아질 때 아래 화면이 딸려 올라오지 않는다.
 */
export function useHeldHeight<T extends HTMLElement>(content: unknown): RefObject<T | null> {
  const ref = useRef<T>(null);
  const held = useRef({ width: 0, height: 0 });
  // biome-ignore lint/correctness/useExhaustiveDependencies: 내용이 바뀐 렌더에서 다시 잰다.
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const measure = () => {
      const width = box.clientWidth;
      const height = Math.ceil(box.firstElementChild?.getBoundingClientRect().height ?? 0);
      // 너비가 바뀌면 줄 수가 달라지므로 예전 높이는 버린다.
      const kept = width === held.current.width ? held.current.height : 0;
      held.current = { width, height: Math.max(kept, height) };
      box.style.setProperty("--held", `${held.current.height}px`);
    };
    measure();
    const resize = new ResizeObserver(() => {
      if (box.clientWidth !== held.current.width) measure();
    });
    resize.observe(box);
    return () => resize.disconnect();
  }, [content]);
  return ref;
}
