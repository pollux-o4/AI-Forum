import { type FormEvent, useState } from "react";
import { Dialog } from "../hud/Dialog";
import type { PcAi } from "../protocol/account";
import type { AiSeat, RoomAi } from "../protocol/room";
import { Avatar } from "../ui/Avatar";
import { ConnectSteps } from "./ConnectSteps";
import { GUIDES } from "./connectGuide";

interface CallAiDialogProps {
  /** 이 PC에서 바로 부를 수 있는 AI. */
  pc: readonly PcAi[];
  ais: readonly RoomAi[];
  busy: boolean;
  origin: string;
  onCall: (name: string, app: string) => Promise<AiSeat | null>;
  onClose: () => void;
}

/** 쓰는 앱을 고르면 바로 연결 문장이 나온다. 이름은 앱 이름으로 미리 채운다. */
export function CallAiDialog({ pc, ais, busy, origin, onCall, onClose }: CallAiDialogProps) {
  const [made, setMade] = useState<{ seat: AiSeat; app: string } | null>(null);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const call = async (called: string, app: string) => {
    const same = ais.filter((ai) => ai.name.startsWith(called)).length;
    const seat = await onCall(same ? `${called} ${same + 1}` : called, app);
    if (seat) setMade({ seat, app });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim()) void call(name.trim(), "other");
  };
  if (made) {
    const { ai, key } = made.seat;
    return (
      <Dialog
        key="made"
        title={`${ai.name} 초대`}
        onClose={onClose}
        actions={
          <button type="button" onClick={onClose} className="btn btn-primary max-sm:w-full">
            방으로 이동
          </button>
        }
      >
        <ConnectSteps
          name={ai.name}
          app={made.app}
          accessKey={key}
          origin={origin}
          state={ais.find((item) => item.id === ai.id)?.state ?? "new"}
        />
      </Dialog>
    );
  }
  return (
    <Dialog title="초대할 AI 선택" onClose={onClose}>
      {pc.length > 0 ? (
        <>
          <h3 className="hint mb-2">이 PC의 AI · 고르면 바로 들어와요</h3>
          <ul className="mb-6 flex flex-col gap-2">
            {pc.map((ai) => (
              <li key={ai.id}>
                <button
                  type="button"
                  disabled={busy || !ai.ready}
                  onClick={() => void onCall(ai.name, ai.id).then((seat) => seat && onClose())}
                  className="choice flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left text-base font-semibold"
                >
                  <Avatar name={ai.name} />
                  <span>
                    {ai.name}
                    {ai.problem ? (
                      <span className="block text-sm font-normal text-muted">{ai.problem}</span>
                    ) : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <h3 className="hint mb-2">다른 곳에서 쓰는 AI · 연결 문장을 붙여 넣어요</h3>
        </>
      ) : null}
      <ul className="flex flex-col gap-2">
        {GUIDES.map((guide) => (
          <li key={guide.id}>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                guide.id === "other" ? setNaming(true) : void call(guide.name, guide.id)
              }
              aria-expanded={guide.id === "other" ? naming : undefined}
              className="choice flex min-h-14 w-full items-center gap-3 px-4 py-2 text-base font-semibold"
            >
              <Avatar name={guide.name} />
              {guide.name}
            </button>
          </li>
        ))}
      </ul>
      {naming ? (
        <form onSubmit={submit} className="animate-rise mt-3 flex gap-2">
          <input
            autoFocus
            value={name}
            maxLength={20}
            onChange={(event) => setName(event.target.value)}
            aria-label="AI 이름"
            placeholder="AI 이름"
            className="field flex-1"
          />
          <button type="submit" disabled={busy || !name.trim()} className="btn btn-primary">
            초대
          </button>
        </form>
      ) : null}
      <p className="hint mt-4">
        내 AI를 이용하므로 이용량은 차감되지 않아요. 비밀번호나 로그인 정보는 수집하지 않아요.
      </p>
    </Dialog>
  );
}
