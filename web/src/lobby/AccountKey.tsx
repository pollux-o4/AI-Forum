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
          가진 열쇠로 계정 열기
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
            열기
          </button>
        </div>
        <p className="hint">이 기기는 그 계정으로 바뀌고, 지금 목록은 보이지 않게 됩니다.</p>
      </form>
      {made ? (
        <div className="flex flex-col gap-2">
          <CopyField label="계정 열쇠" value={made} />
          <p className="hint">
            이 열쇠가 있으면 누구나 이 계정을 쓸 수 있습니다. 다시 볼 수 없으니 안전한 곳에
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
          이 기기의 계정 열쇠 만들기
        </button>
      )}
    </div>
  );
}
