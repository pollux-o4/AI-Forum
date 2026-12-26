import { type FormEvent, useState } from "react";
import { AiRow } from "./AiRow";
import { GUIDES } from "./connectGuide";

interface AppPickerProps {
  busy: boolean;
  /** 이미 연결한 앱. 같은 앱을 두 번 연결하지 않게 목록에서 뺀다. */
  connected: readonly string[];
  onPick: (name: string, app: string) => void;
}

/** 새로 연결할 앱을 고른다. 이름은 앱 이름으로 채우고, 목록에 없으면 적는다. */
export function AppPicker({ busy, connected, onPick }: AppPickerProps) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim()) onPick(name.trim(), "other");
  };
  return (
    <>
      <ul className="flex flex-col gap-2">
        {GUIDES.filter(({ id }) => id === "other" || !connected.includes(id)).map((guide) => (
          <AiRow
            key={guide.id}
            name={guide.name}
            disabled={busy}
            onPick={() => (guide.id === "other" ? setNaming(true) : onPick(guide.name, guide.id))}
          />
        ))}
      </ul>
      {naming ? (
        <form onSubmit={submit} className="animate-rise mt-3 flex gap-2">
          <input
            // biome-ignore lint/a11y/noAutofocus: 방금 이름을 적겠다고 눌러서 나타난 칸이다.
            autoFocus
            value={name}
            maxLength={20}
            onChange={(event) => setName(event.target.value)}
            aria-label="AI 이름"
            placeholder="AI 이름"
            className="field flex-1"
          />
          <button type="submit" disabled={busy || !name.trim()} className="btn btn-primary">
            연결
          </button>
        </form>
      ) : null}
      <p className="hint mt-4">
        한 번만 연결하면 모든 방에서 부를 수 있어요. 비밀번호나 로그인 정보는 받지 않아요.
      </p>
    </>
  );
}
