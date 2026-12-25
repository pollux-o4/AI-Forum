import { takePreloaded } from "./preloaded";
import { roomHref } from "./screens";
import type { WebSocketFactory } from "./sync/liveSocket";
import { createRoomClient, type RoomBoot } from "./sync/roomClient";

export type RoomClient = ReturnType<typeof createRoomClient>;

/** 방 화면이 바깥과 닿는 자리. 스토리는 이것만 바꿔 실제 화면을 원하는 상황에서 돌린다. */
export interface RoomConnection {
  client: RoomClient;
  /** HTML이 미리 물어 둔 첫 값. */
  boot?: Promise<RoomBoot | null>;
  openSocket?: WebSocketFactory;
  address: {
    read: () => string | null;
    write: (roomId: string) => void;
    /** 뒤로 가기로 주소가 바뀌면 부른다. 돌려준 함수로 그만둔다. */
    watch: (onMove: () => void) => () => void;
  };
}

const readRoom = () => window.location.pathname.match(/^\/room\/([^/]+)/)?.[1] ?? null;

export const connectToRooms = (): RoomConnection => ({
  client: createRoomClient(),
  boot: takePreloaded<RoomBoot>(),
  address: {
    read: readRoom,
    write: (roomId) => {
      const from = readRoom();
      if (from === roomId) return;
      // 방에서 방으로 옮길 때만 기록을 남겨, 뒤로 가기가 보던 방으로 돌아가게 한다.
      window.history[from ? "pushState" : "replaceState"](null, "", roomHref(roomId));
    },
    watch: (onMove) => {
      window.addEventListener("popstate", onMove);
      return () => window.removeEventListener("popstate", onMove);
    },
  },
});
