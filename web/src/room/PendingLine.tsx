import type { Ask, RoomAi } from "../protocol/room";
import { Avatar } from "../ui/Avatar";
import { Elapsed } from "./Elapsed";

const DOING: Partial<Record<Ask["stage"], string>> = {
  opinion: "의견을 쓰고 있어요",
  rebut: "다른 의견을 검토하고 있어요",
  reply: "지적에 답하고 있어요",
  brief: "추천안을 정리하고 있어요",
};

/** 지금 답을 쓰는 AI. 답이 오면 같은 자리에서 말로 바뀐다. */
export function PendingLine({ ai, stage }: { ai: RoomAi; stage: Ask["stage"] }) {
  return (
    <div className="flex gap-3">
      <span className="animate-breathe">
        <Avatar name={ai.name} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline justify-between gap-3 text-[0.8125rem] font-semibold">
          <span className="truncate text-muted">{ai.name}</span>
          {ai.since ? <Elapsed since={ai.since} /> : null}
        </p>
        <p className="text-[0.9375rem] leading-relaxed text-muted">{DOING[stage]}</p>
      </div>
    </div>
  );
}
