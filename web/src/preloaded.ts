declare global {
  interface Window {
    /** HTML이 스크립트를 받는 동안 미리 물어 둔 첫 화면의 값(PERF-001). */
    __boot?: Promise<unknown>;
  }
}

/** 미리 물어 둔 값을 한 번만 꺼낸다. 없거나 실패했으면 null이라, 화면이 직접 다시 묻는다. */
export function takePreloaded<T>(): Promise<T | null> {
  const promise = window.__boot as Promise<T | null> | undefined;
  window.__boot = undefined;
  return promise?.catch(() => null) ?? Promise.resolve(null);
}
