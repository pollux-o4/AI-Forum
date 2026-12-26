// 서버가 깨울 수 없는 AI가 언제 오는지 (FORUM-016). 어느 화면에서나 같은 말로 알린다.
import { describeSince, nearTime } from "./time";

export interface Visits {
  /** 앱이 마지막으로 확인하러 온 때. 없으면 아직 연결 문장을 쓰지 않았다. */
  seen_at?: string;
  /** 보통 몇 초마다 오는지. 아직 모르면 없다. */
  every?: number;
}

/** 앱의 예약은 몇 분씩 밀린다. 1분 단위로 말하면 아는 것보다 정확한 척하게 된다. */
const ROUND_MS = 5 * 60_000;

/** 다음에 올 시각. 모르거나 이미 지났으면 없다. 지난 약속을 보여 주면 거짓말이 된다. */
export function nextVisit({ seen_at, every }: Visits, now: number): string | undefined {
  if (!seen_at || !every) return undefined;
  const next = Date.parse(seen_at) + every * 1000;
  return next > now ? `${nearTime(Math.ceil(next / ROUND_MS) * ROUND_MS)}쯤` : undefined;
}

export function describeVisits(ai: Visits, now: number): string {
  if (!ai.seen_at) return "연결 대기 중";
  const next = nextVisit(ai, now);
  return next ? `${next} 확인` : `마지막 확인 ${describeSince(ai.seen_at, now)}`;
}

/** 이름들을 한 문장에 넣는다. "피클(10:40쯤), 뮤즈" */
export function describeArrivals(ais: readonly (Visits & { name: string })[], now: number): string {
  return ais
    .map((ai) => {
      const next = nextVisit(ai, now);
      return next ? `${ai.name}(${next})` : ai.name;
    })
    .join(", ");
}
