// 내 AI 계약 (FORUM-015). 한 번 연결하면 어느 방에서나 같은 AI다.
import type { Visits } from "./visits";

export interface Companion extends Visits {
  id: string;
  name: string;
  app: string;
  /** 들어가 있는 방의 수. */
  rooms: number;
}

/** 방금 만든 연결. 열쇠는 한 번만 보여 준다. */
export interface Connection {
  ai: Companion;
  key: string;
}
