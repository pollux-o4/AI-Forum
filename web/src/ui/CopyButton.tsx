import { useEffect, useState } from "react";

interface CopyButtonProps {
  /** 무엇을 복사하는지. */
  label: string;
  value: string;
  /** 글 아래에 조용히 둘 때. */
  quiet?: boolean;
  /** 복사하지 못했을 때. 직접 고르는 길을 알려야 한다. */
  onBlocked?: () => void;
}

/** 복사하고, 됐는지 그 자리에서 알린다. */
export function CopyButton({ label, value, quiet, onBlocked }: CopyButtonProps) {
  const [result, setResult] = useState<"done" | "blocked" | null>(null);
  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => setResult(null), 2000);
    return () => window.clearTimeout(timer);
  }, [result]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setResult("done");
    } catch {
      setResult("blocked"); // https가 아닌 주소에서는 브라우저가 막는다.
      onBlocked?.();
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`${label} 복사`}
      className={`btn min-w-18 px-3 ${quiet ? "btn-plain -ml-3 justify-start" : ""}`}
    >
      <span aria-live="polite">
        {result === "done" ? "복사됨" : result === "blocked" ? "복사 안 됨" : "복사"}
      </span>
    </button>
  );
}
