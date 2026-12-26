import type { RoomView } from "./protocol/room";
import { AiDialog } from "./room/AiDialog";
import { CallAiDialog } from "./room/CallAiDialog";
import { RoomSettings } from "./room/RoomSettings";
import type { useRooms } from "./useRooms";

export type OpenDialog = { kind: "call" | "settings" | "new" } | { kind: "ai"; id: string };

interface RoomDialogsProps {
  open: OpenDialog;
  desk: ReturnType<typeof useRooms>;
  view: RoomView | null;
  now: number;
  onClose: () => void;
}

/** 방에서 눌러야 열리는 창들. 한 번에 하나만 뜬다. */
export function RoomDialogs({ open, desk, view, now, onClose }: RoomDialogsProps) {
  const { busy } = desk;
  const { origin } = window.location;
  const ais = view?.ais ?? [];
  const pc = desk.account?.pc ?? [];
  if (open.kind === "call") {
    return (
      <CallAiDialog
        pc={pc}
        ais={ais}
        busy={busy}
        origin={origin}
        onCall={desk.callAi}
        onClose={onClose}
      />
    );
  }
  if (open.kind !== "ai") {
    const room = open.kind === "settings" ? view?.room : undefined;
    return (
      <RoomSettings
        room={room}
        busy={busy}
        onSave={room ? desk.configure : desk.createRoom}
        onClose={onClose}
      />
    );
  }
  const ai = ais.find(({ id }) => id === open.id);
  return ai ? (
    <AiDialog
      ai={ai}
      local={pc.some(({ id }) => id === ai.app)}
      busy={busy}
      now={now}
      origin={origin}
      onRenew={() => desk.renewKey(ai.id)}
      onRemove={() => void desk.removeAi(ai.id).then((left) => left && onClose())}
      onClose={onClose}
    />
  ) : null;
}
