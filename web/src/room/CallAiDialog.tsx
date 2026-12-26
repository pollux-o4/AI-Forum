import { useState } from "react";
import { AiRow } from "../ais/AiRow";
import { AppPicker } from "../ais/AppPicker";
import { ConnectSteps } from "../ais/ConnectSteps";
import { doorOf } from "../ais/connectGuide";
import type { AiDoor } from "../ais/door";
import { Dialog } from "../hud/Dialog";
import type { PcAi } from "../protocol/account";
import type { Companion } from "../protocol/companion";
import type { AiSeat, RoomAi } from "../protocol/room";
import { describeVisits } from "../protocol/visits";
import { Fold } from "../ui/Fold";

interface CallAiDialogProps {
  /** 이 PC에서 바로 부를 수 있는 AI. */
  pc: readonly PcAi[];
  /** 한 번 연결해 둔 내 AI. */
  companions: readonly Companion[];
  ais: readonly RoomAi[];
  busy: boolean;
  now: number;
  door: AiDoor;
  /** 연결해 둔 AI를 부른다. */
  onBring: (companion: string) => Promise<AiSeat | null>;
  /** 이 PC의 AI를 부르거나, 새 AI를 연결하며 부른다. */
  onCall: (name: string, app: string) => Promise<AiSeat | null>;
  onClose: () => void;
}

/** 이미 아는 AI는 한 번 눌러 부른다. 연결은 처음 만나는 AI에게만 필요하다. */
export function CallAiDialog(props: CallAiDialogProps) {
  const { pc, ais, busy, now, onClose } = props;
  const [made, setMade] = useState<{ seat: AiSeat; key: string; app: string } | null>(null);
  if (made) {
    const { ai } = made.seat;
    return (
      <Dialog
        title={`${ai.name} 연결`}
        onClose={onClose}
        actions={
          <button type="button" onClick={onClose} className="btn btn-primary max-sm:w-full">
            방으로 이동
          </button>
        }
      >
        <ConnectSteps
          name={ai.name}
          address={doorOf(made.app, made.key, props.door)}
          joined={(ais.find((item) => item.id === ai.id)?.state ?? "new") !== "new"}
        />
      </Dialog>
    );
  }
  const here = new Set(ais.map(({ companion }) => companion));
  const known = props.companions.filter(({ id }) => !here.has(id));
  const enter = (seat: Promise<AiSeat | null>) => void seat.then((done) => done && onClose());
  const picker = (
    <AppPicker
      busy={busy}
      connected={props.companions.map(({ app }) => app)}
      onPick={(name, app) =>
        void props
          .onCall(name, app)
          .then((seat) => seat?.key && setMade({ seat, key: seat.key, app }))
      }
    />
  );
  return (
    <Dialog title="초대할 AI 선택" onClose={onClose}>
      <div className="flex flex-col gap-6">
        {known.length > 0 ? (
          <section>
            <h3 className="hint mb-2">내 AI</h3>
            <ul className="flex flex-col gap-2">
              {known.map((ai) => (
                <AiRow
                  key={ai.id}
                  name={ai.name}
                  note={describeVisits(ai, now)}
                  disabled={busy}
                  onPick={() => enter(props.onBring(ai.id))}
                />
              ))}
            </ul>
          </section>
        ) : null}
        {pc.length > 0 ? (
          <section>
            <h3 className="hint mb-2">이 PC의 AI</h3>
            <ul className="flex flex-col gap-2">
              {pc.map((ai) => (
                <AiRow
                  key={ai.id}
                  name={ai.name}
                  note={ai.problem ?? "부르면 바로 답해요"}
                  disabled={busy || !ai.ready}
                  onPick={() => enter(props.onCall(ai.name, ai.id))}
                />
              ))}
            </ul>
          </section>
        ) : null}
        {known.length > 0 ? (
          <Fold title="새 AI 연결">{picker}</Fold>
        ) : (
          <section>
            <h3 className="hint mb-2">새 AI 연결</h3>
            {picker}
          </section>
        )}
      </div>
    </Dialog>
  );
}
