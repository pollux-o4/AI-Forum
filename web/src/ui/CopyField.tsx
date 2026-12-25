import { useEffect, useState } from "react";

/** 복사할 글. 클립보드를 쓸 수 없어도 직접 고를 수 있게 늘 보여 준다. */
export function CopyField({ label, value }: { label: string; value: string }) {
  const [result, setResult] = useState<"done" | "blocked" | null>(null);
  useEffect(() => {
    if (result !== "done") return;
    const timer = window.setTimeout(() => setResult(null), 2000);
    return () => window.clearTimeout(timer);
  }, [result]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setResult("done");
    } catch {
      setResult("blocked"); // https가 아닌 주소에서는 브라우저가 막는다.
    }
  };
  return (
    <div className="flex items-start gap-2 rounded-2xl bg-fill p-2 pl-4">
      <p className="min-w-0 flex-1 py-2 text-[0.8125rem] leading-relaxed break-words text-label select-all">
        {value}
        {result === "blocked" ? (
          <span role="status" className="mt-1 block text-muted select-none">
            브라우저가 복사를 차단했어요. 위 내용을 선택해 직접 복사하세요.
          </span>
        ) : null}
      </p>
      <button
        type="button"
        onClick={copy}
        aria-label={`${label} 복사`}
        className="btn min-w-18 px-3"
      >
        <span aria-live="polite">{result === "done" ? "복사됨" : "복사"}</span>
      </button>
    </div>
  );
}
