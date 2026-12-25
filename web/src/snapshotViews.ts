import type { ForumSession, SessionSnapshot, StageEvent } from "./protocol/forum";

/** 화면에 보이는 발언자와 겹치지 않게, 가장 최근에 말한 사람을 반론 상대 맨 앞에 둔다. */
export function rebuttalOpponents(snapshot: SessionSnapshot | null, actorId: string) {
  const speakers = snapshot?.session.participants.filter(
    (p) => p.role !== "audience" && p.id !== actorId,
  );
  const recent = snapshot?.stage_events?.findLast((e) => e.speaker_id !== actorId)?.speaker_id;
  return (speakers ?? []).sort((a, b) => Number(b.id === recent) - Number(a.id === recent));
}

/**
 * 무대에서 들리는 말이 속한 순서. 서버는 말을 마치자마자 다음 순서로 넘어가지만, 화면은 아직 그 말을 하고 있다.
 * 시작 전이면 -1, 모두 마쳤으면 순서의 수.
 */
export function shownPhase(
  session: ForumSession | undefined,
  spoken: StageEvent | null,
  replaying: boolean,
): number {
  if (!session || session.status === "draft") return -1;
  const { phases } = session.blueprint;
  if (session.status === "completed" && !replaying) return phases.length;
  const index = phases.findIndex(({ id }) => id === spoken?.phase_id);
  return index === -1 ? session.current_phase_index : index;
}
