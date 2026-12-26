import type { Account } from "../protocol/account";
import type { AiSeat, OwnerAct, Post, Room, RoomView } from "../protocol/room";
import { aiCalls } from "./aiClient";
import { type ClientOptions, createRequester, encodeId } from "./request";

export interface RoomBoot {
  account: Account;
  rooms: Room[];
  /** 함께 의논해 볼 주제. 예시 AI는 이 주제에 맞는 말을 안다. */
  starters: string[];
}

export function createRoomClient(options: ClientOptions = {}) {
  const requester = createRequester(options);
  const { requestJson, send } = requester;
  const at = (roomId: string, rest = "") => `/api/rooms/${encodeId(roomId)}${rest}`;
  return {
    ...aiCalls(requester),
    boot: () => requestJson<RoomBoot>("/api/rooms/boot"),
    open: (roomId: string) => requestJson<RoomView>(at(roomId)),
    create: (title: string) => send<Room>("POST", "/api/rooms", { title }),
    configure: (roomId: string, title: string, auto: boolean) =>
      send<RoomView>("PUT", at(roomId), { title, auto }),
    addAi: (roomId: string, name: string, app: string) =>
      send<AiSeat>("POST", at(roomId, "/ais"), { name, app }),
    /** 연결해 둔 AI를 방에 부른다. */
    bringAi: (roomId: string, companion: string) =>
      send<AiSeat>("POST", at(roomId, "/ais"), { companion }),
    removeAi: (roomId: string, aiId: string) =>
      send<RoomView>("DELETE", at(roomId, `/ais/${encodeId(aiId)}`)),
    /** 저장할 파일의 주소. */
    fileHref: (roomId: string, seq: number, index: number) =>
      at(roomId, `/posts/${seq}/files/${index + 1}`),
    act: (roomId: string, act: OwnerAct) => send<RoomView>("POST", at(roomId, "/act"), act),
    readPost: (roomId: string, seq: number) => requestJson<Post>(at(roomId, `/posts/${seq}`)),
  };
}
