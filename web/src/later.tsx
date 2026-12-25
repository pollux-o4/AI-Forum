import { type ComponentType, lazy, Suspense } from "react";

/** 처음 화면에는 필요 없는 조각. 받는 동안 자리를 비워 두고, preload로 누르기 전에 미리 받는다. */
export function later<P extends object>(load: () => Promise<ComponentType<P>>) {
  const Part = lazy(async () => ({ default: await load() })) as unknown as ComponentType<P>;
  // biome-ignore lint/correctness/noComponentHookFactories: 모듈을 읽을 때 한 번만 만들므로 상태가 초기화되지 않는다.
  const Later = (props: P) => (
    <Suspense fallback={null}>
      <Part {...props} />
    </Suspense>
  );
  return Object.assign(Later, { preload: () => void load() });
}
