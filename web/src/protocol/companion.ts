// 내 AI 계약 (FORUM-015). 한 번 연결하면 어느 방에서나 같은 AI다.
import { describeSince } from "./time";

export interface Companion {
  id: string;
  name: string;
  app: string;
  /** 앱이 마지막으로 확인하러 온 때. 없으면 아직 연결 문장을 쓰지 않았다. */
  seen_at?: string;
  /** 들어가 있는 방의 수. */
  rooms: number;
}

/** 방금 만든 연결. 열쇠는 한 번만 보여 준다. */
export interface Connection {
  ai: Companion;
  key: string;
}

export const describeCompanion = ({ seen_at }: Companion, now: number): string =>
  seen_at ? `최근 접속: ${describeSince(seen_at, now)}` : "연결 대기 중";
