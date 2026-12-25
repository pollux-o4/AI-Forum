import { useCallback, useEffect, useState } from "react";
import { formatKoreanError } from "./sessionErrors";

const NOTICE_MS = 6000;

/** 다른 화면이나 로그인 제공자에서 돌아온 결과. 주소의 `이름=값`마다 할 말이 있다. */
const ARRIVALS: Record<string, string> = {
  "kept=1": "로그인했어요. 다른 기기에서도 같은 방법으로 로그인하면 계속 이용할 수 있어요.",
  "kept=0": "로그인을 완료하지 못했어요. 기존 내용은 이 기기에 그대로 저장돼 있어요.",
  "deleted=1": "계정을 삭제했어요.",
};

/** 새로고침해도 되풀이하지 않게 주소에서 지운다. */
function takeArrival(): string | null {
  const url = new URL(window.location.href);
  const found = [...url.searchParams].find(([name, value]) => `${name}=${value}` in ARRIVALS);
  if (!found) return null;
  url.searchParams.delete(found[0]);
  window.history.replaceState(null, "", url);
  return ARRIVALS[found.join("=")];
}

/** 모든 화면이 함께 쓰는 알림 한 자리. 잠시 뒤 스스로 사라진다. */
export function useNotice() {
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    const arrival = takeArrival();
    if (arrival) setNotice(arrival);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const report = useCallback((err: unknown) => setNotice(formatKoreanError(err)), []);
  return { notice, setNotice, report };
}
