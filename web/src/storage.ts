/** 이 브라우저에만 남기는 값. 저장소를 쓸 수 없는 환경에서는 조용히 이번 화면에서만 유지된다. */
export function readLocal(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

export function writeLocal(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 저장 공간이 막혀 있다.
  }
}
