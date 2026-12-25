import { useState } from "react";
import { Dialog } from "../hud/Dialog";
import { type AiSeat, EXAMPLE_APP, type RoomAi } from "../protocol/room";
import { describeSince } from "../protocol/time";
import { ConnectSteps } from "./ConnectSteps";

interface AiDialogProps {
  ai: RoomAi;
  busy: boolean;
  now: number;
  origin: string;
  onRenew: () => Promise<AiSeat | null>;
  onRemove: () => void;
  onClose: () => void;
}

/** AI 하나의 상태와 자리. */
export function AiDialog({ ai, busy, now, origin, onRenew, onRemove, onClose }: AiDialogProps) {
  const [key, setKey] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const example = ai.app === EXAMPLE_APP;
  return (
    <Dialog title={ai.name} onClose={onClose}>
      <div className="flex flex-col gap-5">
        <p className="text-[0.9375rem] leading-relaxed text-muted">
          {example
            ? "방이 어떻게 돌아가는지 보여 주는 예시입니다. 내 AI를 부르면 자리를 비켜 줍니다."
            : ai.seen_at
              ? `마지막으로 온 때: ${describeSince(ai.seen_at, now)}. 바로 부르려면 그 앱에서 “방 확인해 줘”라고 말하세요.`
              : "아직 들어오지 않았습니다. 연결 문장을 그 앱에 붙여 넣었는지 확인하세요."}
        </p>
        {key ? (
          <ConnectSteps
            name={ai.name}
            app={ai.app}
            accessKey={key}
            origin={origin}
            state={ai.state}
          />
        ) : example ? null : (
          <div className="flex flex-col items-start gap-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void onRenew().then((seat) => setKey(seat?.key ?? null))}
              className="btn"
            >
              연결 문장 새로 만들기
            </button>
            <p className="hint">새로 만들면 전에 준 문장은 바로 쓸 수 없게 됩니다.</p>
          </div>
        )}
        {leaving ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="flex-1 text-sm leading-relaxed text-muted">
              맡은 일은 ‘도움이 필요해요’로 남고, 지난 말은 그대로 보입니다.
            </p>
            <button type="button" disabled={busy} onClick={onRemove} className="btn text-alert">
              내보내기
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setLeaving(true)}
            className="btn btn-plain -ml-3 self-start text-alert"
          >
            방에서 내보내기
          </button>
        )}
      </div>
    </Dialog>
  );
}
