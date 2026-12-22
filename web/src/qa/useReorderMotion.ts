import { type RefObject, useLayoutEffect, useRef } from "react";

/** 순위가 바뀐 항목을 이전 위치에서 미끄러뜨린다. transform만 움직여 배치를 다시 계산하지 않는다. */
export function useReorderMotion(list: RefObject<HTMLElement | null>, order: string): void {
  const tops = useRef(new Map<Element, number>());
  // biome-ignore lint/correctness/useExhaustiveDependencies: 순서가 바뀐 렌더에서만 측정한다.
  useLayoutEffect(() => {
    const next = new Map<Element, number>();
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const child of list.current?.children ?? []) {
      const top = (child as HTMLElement).offsetTop;
      const shift = (tops.current.get(child) ?? top) - top;
      next.set(child, top);
      if (shift === 0 || still) continue;
      child.animate([{ transform: `translateY(${shift}px)` }, { transform: "none" }], {
        duration: 260,
        easing: "cubic-bezier(0.23, 1, 0.32, 1)",
      });
    }
    tops.current = next;
  }, [list, order]);
}
