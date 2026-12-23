import { parseSessionIdFromPath, updateUrlSession } from "./sessionUrl";
import { createForumClient } from "./sync/forumClient";
import type { WebSocketLike } from "./sync/liveSocket";

export type ForumClient = ReturnType<typeof createForumClient>;

/** 앱이 바깥과 닿는 자리. 스토리는 이것만 바꿔 실제 앱을 원하는 상황에서 돌린다. */
export interface ForumConnection {
  client: ForumClient;
  /** 없으면 브라우저의 WebSocket을 쓴다. */
  openSocket?: (url: string) => WebSocketLike;
  address: {
    read: () => string | null;
    write: (sessionId: string, mode: "replace" | "push") => void;
  };
}

export const connectToServer = (): ForumConnection => ({
  client: createForumClient(),
  address: {
    read: () => parseSessionIdFromPath(window.location.pathname),
    write: updateUrlSession,
  },
});
