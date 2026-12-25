import { useEffect } from "react";

const SERVICE = "AI-Forum";

/** 탭의 이름. 내 답을 기다리는 개수를 앞에 두어 다른 탭에 있어도 알아챈다. */
export function useTitle(name = "", waiting = 0) {
  useEffect(() => {
    const badge = waiting > 0 ? `(${waiting}) ` : "";
    document.title = `${badge}${name ? `${name} · ` : ""}${SERVICE}`;
  }, [name, waiting]);
}
