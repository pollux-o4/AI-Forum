import { useCallback, useEffect, useState } from "react";
import { formatKoreanError } from "./sessionErrors";

const NOTICE_MS = 6000;

const KEPT_NOTICES: Record<string, string> = {
  "1": "로그인했어요. 다른 기기에서도 같은 방법으로 로그인하면 계속 이용할 수 있어요.",
  "0": "로그인을 완료하지 못했어요. 기존 내용은 이 기기에 그대로 저장돼 있어요.",
};

/** 로그인하고 돌아온 결과. 새로고침해도 되풀이하지 않게 주소에서 지운다. */
function takeKeptNotice(): string | null {
  const url = new URL(window.location.href);
  const kept = url.searchParams.get("kept");
  if (kept === null) return null;
  url.searchParams.delete("kept");
  window.history.replaceState(null, "", url);
  return KEPT_NOTICES[kept] ?? null;
}

/** 모든 화면이 함께 쓰는 알림 한 자리. 잠시 뒤 스스로 사라진다. */
export function useNotice() {
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    const kept = takeKeptNotice();
    if (kept) setNotice(kept);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const report = useCallback((err: unknown) => setNotice(formatKoreanError(err)), []);
  return { notice, setNotice, report };
}
