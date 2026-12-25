// 스냅샷 병합 규칙(DATA-001). REST와 WebSocket이 어떤 순서로 도착해도 같은 상태가 된다.
// 모든 함수는 바뀐 것이 없으면 받은 참조를 그대로 돌려준다.
import type {
  ForumSession,
  Point,
  QaBoardItem,
  SessionSnapshot,
  StageEvent,
  WsMessage,
} from "../protocol/forum";

/** 내용이 같으면 이전 참조를 유지해 불필요한 알림과 렌더를 막는다. */
function keep<T>(prev: T, next: T): T {
  return prev === next || JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
}

/** seq를 키로 한 합집합. 이미 받은 발언은 바뀌거나 사라지지 않는다. */
export function mergeStageEventLists(
  existing: readonly StageEvent[],
  incoming: readonly StageEvent[],
): StageEvent[] {
  const seqs = new Set(existing.map((event) => event.seq));
  const ids = new Set(existing.map((event) => event.id));
  const added = incoming.filter((event) => {
    if (seqs.has(event.seq) || ids.has(event.id)) return false;
    seqs.add(event.seq);
    ids.add(event.id);
    return true;
  });
  if (added.length === 0) return existing as StageEvent[];
  return [...existing, ...added].sort((a, b) => a.seq - b.seq);
}

/** 질문 하나를 반영하고, 그 질문에 합쳐진 원본은 병합됨으로 표시한다. */
export function mergeQaItem(
  existing: readonly QaBoardItem[],
  incoming: QaBoardItem,
): QaBoardItem[] {
  if (!incoming?.id?.trim()) return existing as QaBoardItem[];
  const sources = new Set(incoming.merged_from);
  const next = existing.map((item) => {
    if (item.id === incoming.id) return keep(item, incoming);
    if (sources.has(item.id) && item.status !== "merged")
      return { ...item, status: "merged" as const };
    return item;
  });
  if (!existing.some((item) => item.id === incoming.id)) next.push(incoming);
  else if (next.every((item, i) => item === existing[i])) return existing as QaBoardItem[];
  return next;
}

/** 서버는 세션을 저장할 때마다 updated_at을 늘린다. 소수점 자릿수가 달라도 Z를 떼면 글자 순서가 시간 순서다. */
function isOlder(next: ForumSession, prev: ForumSession): boolean {
  return next.updated_at.replace("Z", "") < prev.updated_at.replace("Z", "");
}

/** 세션이 더 옛것이거나 이미 받은 발언이 빠져 있으면 그 스냅샷은 더 오래된 것이다. */
function isStale(prev: SessionSnapshot, next: SessionSnapshot): boolean {
  if (isOlder(next.session, prev.session)) return true;
  const seqs = new Set(next.stage_events?.map((event) => event.seq));
  return (prev.stage_events ?? []).some((event) => !seqs.has(event.seq));
}

/** id를 키로 seq가 큰 쪽을 남긴다(DATA-005). 처음 나온 순서를 지키고, 바뀐 것이 없으면 기존 참조를 돌려준다. */
export function mergePoints(existing: readonly Point[], incoming: readonly Point[]): Point[] {
  if (incoming.length === 0) return existing as Point[];
  const index = new Map(existing.map((point, i) => [point.id, i]));
  let next: Point[] | null = null;
  for (const point of incoming) {
    const i = index.get(point.id);
    if (i === undefined) {
      next ??= [...existing];
      index.set(point.id, next.length);
      next.push(point);
    } else {
      const current = (next ?? existing)[i];
      if (point.seq > current.seq) {
        next ??= [...existing];
        next[i] = point;
      }
    }
  }
  return next ?? (existing as Point[]);
}

export function mergeSnapshot(
  prev: SessionSnapshot | null,
  next: SessionSnapshot,
): SessionSnapshot {
  if (!prev || prev.session.id !== next.session.id) return next;
  const events = mergeStageEventLists(prev.stage_events ?? [], next.stage_events ?? []);
  const prevPoints = prev.points ?? [];
  const points = mergePoints(prevPoints, next.points ?? []);
  if (isStale(prev, next)) {
    if (events === prev.stage_events && points === prevPoints) return prev;
    return {
      ...prev,
      stage_events: events,
      points: points === prevPoints ? prev.points : points,
    };
  }
  return keep(prev, {
    ...prev,
    ...next,
    session: keep(prev.session, next.session),
    qa_items: keep(prev.qa_items, next.qa_items ?? prev.qa_items),
    stage_events: events,
    points: points === prevPoints ? prev.points : points,
  });
}

export function applyWsMessage(
  prev: SessionSnapshot | null,
  msg: WsMessage,
): SessionSnapshot | null {
  if (msg.type === "snapshot") return mergeSnapshot(prev, msg.payload as SessionSnapshot);
  if (!prev) return null;
  switch (msg.type) {
    case "stage_event": {
      const events = prev.stage_events ?? [];
      const merged = mergeStageEventLists(events, [msg.payload as StageEvent]);
      return merged === events ? prev : { ...prev, stage_events: merged };
    }
    case "session_update": {
      const session = { ...prev.session, ...(msg.payload as Partial<ForumSession>) };
      if (isOlder(session, prev.session)) return prev;
      return keep(prev, {
        ...prev,
        session,
        frame: session.frame ?? prev.frame,
        proceedings: session.proceedings ?? prev.proceedings,
      });
    }
    case "qa_update": {
      const items = prev.qa_items ?? [];
      const merged = Array.isArray(msg.payload)
        ? keep(items, msg.payload as QaBoardItem[])
        : mergeQaItem(items, msg.payload as QaBoardItem);
      return merged === items ? prev : { ...prev, qa_items: merged };
    }
    case "board_update": {
      const points = prev.points ?? [];
      const merged = mergePoints(points, msg.payload as Point[]);
      return merged === points ? prev : { ...prev, points: merged };
    }
    default:
      return prev;
  }
}
