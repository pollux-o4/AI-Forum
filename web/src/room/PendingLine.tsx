import type { RoomAi } from "../protocol/room";
import { Elapsed } from "./Elapsed";
import { Speaker } from "./Speaker";

/** 지금 답을 쓰는 AI. 답이 오면 같은 자리에서 말로 바뀐다. */
export function PendingLine({ ai, doing }: { ai: RoomAi; doing?: string }) {
  return (
    <Speaker name={ai.name} writing aside={ai.since ? <Elapsed since={ai.since} /> : null}>
      <p className="text-muted">{doing}</p>
    </Speaker>
  );
}
