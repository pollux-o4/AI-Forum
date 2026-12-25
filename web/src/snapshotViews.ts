import type { SessionSnapshot } from "./protocol/forum";

/** 화면에 보이는 발언자와 겹치지 않게, 가장 최근에 말한 사람을 반론 상대 맨 앞에 둔다. */
export function rebuttalOpponents(snapshot: SessionSnapshot | null, actorId: string) {
  const speakers = snapshot?.session.participants.filter(
    (p) => p.role !== "audience" && p.id !== actorId,
  );
  const recent = snapshot?.stage_events?.findLast((e) => e.speaker_id !== actorId)?.speaker_id;
  return (speakers ?? []).sort((a, b) => Number(b.id === recent) - Number(a.id === recent));
}
