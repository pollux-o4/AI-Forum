import { type FormEvent, useState } from "react";
import { CopyField } from "../ui/CopyField";

interface AccountKeyProps {
  busy: boolean;
  onMakeKey: () => Promise<string | null>;
  onRestore: (key: string) => Promise<boolean>;
}

/** 로그인 없이 다른 기기에서 이어 쓰는 길. */
export function AccountKey({ busy, onMakeKey, onRestore }: AccountKeyProps) {
  const [made, setMade] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const restore = async (event: FormEvent) => {
    event.preventDefault();
    if (typed.trim() && (await onRestore(typed.trim()))) setTyped("");
  };
  return (
    <div className="flex flex-col gap-5 text-left">
      <form onSubmit={restore} className="flex flex-col gap-2">
        <label htmlFor="account-key" className="text-sm font-medium">
          복구 코드 입력
        </label>
        <div className="flex gap-2">
          <input
            id="account-key"
            value={typed}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setTyped(event.target.value)}
            className="field flex-1"
          />
          <button type="submit" disabled={busy || !typed.trim()} className="btn">
            로그인
          </button>
        </div>
        <p className="hint">이 기기의 계정이 전환되고, 현재 목록은 표시되지 않아요.</p>
      </form>
      {made ? (
        <div className="flex flex-col gap-2">
          <CopyField label="복구 코드" value={made} />
          <p className="hint">
            이 코드가 있으면 누구나 계정에 접속할 수 있어요. 다시 표시되지 않으니 안전하게
            보관하세요.
          </p>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void onMakeKey().then(setMade)}
          className="btn self-start"
        >
          복구 코드 발급
        </button>
      )}
    </div>
  );
}
