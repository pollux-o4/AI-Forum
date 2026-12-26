import type { PcAi } from "../src/protocol/account";
import type { Companion } from "../src/protocol/companion";
import type { OwnerAct, Post, RoomView } from "../src/protocol/room";
import type { RoomClient, RoomConnection } from "../src/roomConnection";
import type { WebSocketLike } from "../src/sync/liveSocket";
import { fakeAccount } from "./fakeAccount";
import { fakeAis } from "./fakeAis";

export interface FakeRoomOptions {
  view?: RoomView | null;
  empty?: boolean;
  offline?: boolean;
  /** 내 PC에 있는 AI. */
  pc?: PcAi[];
  /** 한 번 연결해 둔 AI. */
  ais?: Companion[];
  onAct?: (act: OwnerAct) => void;
  /** 자세히 읽거나 파일을 열면 오는 글. */
  post?: Post;
}

interface FakeRoomHandle {
  connection: RoomConnection;
  acts: OwnerAct[];
}

const ROOM_STARTERS = ["이번 주말에 뭐 하면 좋을까?", "새 노트북, 어떤 걸 살까?"];

export function fakeRooms(options: FakeRoomOptions = {}): FakeRoomHandle {
  const { view = null, empty = false, offline = false } = options;
  const acts: OwnerAct[] = [];
  const rooms = empty || !view ? [] : [view.room];

  const companions = fakeAis(options.ais);

  const client: RoomClient = {
    ...companions.calls,
    boot: async () => ({
      account: fakeAccount({ pc: options.pc, ais: companions.list() }),
      rooms,
      starters: ROOM_STARTERS,
    }),
    open: async () => view as RoomView,
    create: async (title) => ({ id: "room-new", title, auto: false }),
    configure: async (id, title, auto) =>
      view ? { ...view, room: { id, title, auto } } : ({} as RoomView),
    addAi: async (_roomId, name, app) => ({
      ai: { id: "ai-new", name },
      key: "EXAMPLEKEY1234",
      room: view ?? {
        room: { id: "room-new", title: "우리 방", auto: false },
        seq: 1,
        ais: [{ id: "ai-new", name, app, state: "new" }],
        asks: [],
        names: { "ai-new": name },
        waits: {},
        due: {},
      },
    }),
    bringAi: async (_roomId, companion) => ({
      ai: { id: "ai-new", name: companions.list().find(({ id }) => id === companion)?.name ?? "" },
      room: view as RoomView,
    }),
    removeAi: async () => view as RoomView,
    act: async (_roomId, act) => {
      acts.push(act);
      options.onAct?.(act);
      return view as RoomView;
    },
    readPost: async () =>
      options.post ?? {
        from: view?.ais[0]?.id ?? "ai-1",
        gist: "요약",
        body: "자세한 내용입니다.",
      },
    fileHref: () => "#file",
  };

  const openSocket = (): WebSocketLike => {
    const socket: WebSocketLike = {
      onopen: null,
      onmessage: null,
      onclose: null,
      close: () => {},
    };
    setTimeout(() => {
      if (offline) {
        socket.onclose?.(new CloseEvent("close"));
        return;
      }
      socket.onopen?.(new Event("open"));
      if (view) {
        socket.onmessage?.(new MessageEvent("message", { data: JSON.stringify(view) }));
      }
    });
    return socket;
  };

  return {
    acts,
    connection: {
      client,
      openSocket,
      address: {
        read: () => (view && !empty ? view.room.id : null),
        write: () => {},
        watch: () => () => {},
      },
    },
  };
}
