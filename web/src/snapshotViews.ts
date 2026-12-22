import type { Issue, SessionSnapshot } from "./protocol/forum";

/** 여러 쟁점 요약에 겹쳐 나온 제목은 한 번만 보인다. */
export function uniqueIssues(snapshot: SessionSnapshot | null): Issue[] {
  const byTitle = new Map<string, Issue>();
  for (const issue of snapshot?.issue_summaries?.flatMap((summary) => summary.issues ?? []) ?? []) {
    const key = issue.title.trim().toLowerCase();
    if (key && !byTitle.has(key)) byTitle.set(key, issue);
  }
  return [...byTitle.values()];
}

/** 화면에 보이는 발언자와 겹치지 않게, 가장 최근에 말한 사람을 반론 상대 맨 앞에 둔다. */
export function rebuttalOpponents(snapshot: SessionSnapshot | null, actorId: string) {
  const speakers = snapshot?.session.participants.filter(
    (p) => p.role !== "audience" && p.id !== actorId,
  );
  const recent = snapshot?.stage_events?.findLast((e) => e.speaker_id !== actorId)?.speaker_id;
  return (speakers ?? []).sort((a, b) => Number(b.id === recent) - Number(a.id === recent));
}
