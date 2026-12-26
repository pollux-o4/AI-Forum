import { useState } from "react";
import { ConnectSteps } from "../ais/ConnectSteps";
import { doorOf } from "../ais/connectGuide";
import type { AiDoor } from "../ais/door";
import { Dialog } from "../hud/Dialog";
import type { Connection } from "../protocol/companion";
import { EXAMPLE_APP, type RoomAi } from "../protocol/room";
import { describeVisits } from "../protocol/visits";

interface AiDialogProps {
  ai: RoomAi;
  /** 이 PC의 AI라 연결할 것이 없다. */
  local: boolean;
  busy: boolean;
  now: number;
  door: AiDoor;
  onRenew: () => Promise<Connection | null>;
  onRemove: () => void;
  onClose: () => void;
}

/** AI 하나의 상태와 자리. */
export function AiDialog({
  ai,
  local,
  busy,
  now,
  door,
  onRenew,
  onRemove,
  onClose,
}: AiDialogProps) {
  const [made, setMade] = useState<{ key: string; before?: string } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const example = ai.app === EXAMPLE_APP;
  return (
    <Dialog title={ai.name} onClose={onClose}>
      <div className="flex flex-col gap-5">
        <p className="text-[0.9375rem] leading-relaxed text-muted">
          {example
            ? "방의 진행 과정을 안내하는 예시예요. 내 AI를 초대하면 자동으로 퇴장해요."
            : local
              ? `${ai.problem ?? "이 PC에서 바로 답해요."} ${ai.lens ?? ""}`
              : ai.seen_at
                ? `${describeVisits(ai, now)}. 이 AI는 앱이 확인하러 올 때 답해요. 급하면 해당 앱에서 “방 확인해 줘”라고 요청하세요.`
                : "아직 연결되지 않았어요. 연결 문장을 해당 앱에 붙여 넣었는지 확인하세요."}
        </p>
        {made ? (
          <ConnectSteps
            name={ai.name}
            address={doorOf(ai.app, made.key, door)}
            joined={!!ai.seen_at && ai.seen_at !== made.before}
          />
        ) : example || local ? null : (
          <div className="flex flex-col items-start gap-1">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void onRenew().then(
                  (next) => next && setMade({ key: next.key, before: ai.seen_at }),
                )
              }
              className="btn"
            >
              연결 문장 다시 받기
            </button>
            <p className="hint">이전 문장은 모든 방에서 바로 만료돼요. 참여한 방은 그대로예요.</p>
          </div>
        )}
        {leaving ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="flex-1 text-sm leading-relaxed text-muted">
              담당 업무는 ‘도움 필요’로 변경되고, 지난 대화는 유지돼요.
              {ai.companion ? " 연결은 남아 언제든 다시 부를 수 있어요." : ""}
            </p>
            <button type="button" disabled={busy} onClick={onRemove} className="btn text-alert">
              제외
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setLeaving(true)}
            className="btn btn-plain -ml-3 self-start text-alert"
          >
            방에서 제외
          </button>
        )}
      </div>
    </Dialog>
  );
}
