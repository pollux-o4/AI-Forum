import { parseSessionIdFromPath, updateUrlSession } from "./sessionUrl";
import { type BootPayload, createForumClient } from "./sync/forumClient";
import type { WebSocketLike } from "./sync/liveSocket";

export type ForumClient = ReturnType<typeof createForumClient>;

declare global {
  interface Window {
    __forumBoot?: Promise<BootPayload | null>;
  }
}

/** index.html이 미리 요청해 둔 Promise를 한 번만 꺼내 쓰고 비운다. */
function takePreloadedBoot(): Promise<BootPayload | null> | null {
  if (typeof window === "undefined" || !window.__forumBoot) return null;
  const promise = window.__forumBoot;
  window.__forumBoot = undefined;
  return promise;
}

/** 앱이 바깥과 닿는 자리. 스토리는 이것만 바꿔 실제 앱을 원하는 상황에서 돌린다. */
export interface ForumConnection {
  client: ForumClient;
  /** 없으면 브라우저의 WebSocket을 쓴다. */
  openSocket?: (url: string) => WebSocketLike;
  /** 첫 화면에서 한 번만 쓰는 사전 요청 결과. */
  boot?: Promise<BootPayload | null> | null;
  address: {
    read: () => string | null;
    write: (sessionId: string, mode: "replace" | "push") => void;
  };
}

export const connectToServer = (): ForumConnection => ({
  client: createForumClient(),
  boot: takePreloadedBoot(),
  address: {
    read: () => parseSessionIdFromPath(window.location.pathname),
    write: updateUrlSession,
  },
});
