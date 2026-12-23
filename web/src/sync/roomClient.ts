import type { AiSeat, OwnerAct, Post, Room, RoomView } from "../protocol/room";
import { type ClientOptions, createRequester, encodeId } from "./request";

export function createRoomClient(options: ClientOptions = {}) {
  const { getAccount, requestJson, send } = createRequester(options);
  const at = (roomId: string, rest = "") => `/api/rooms/${encodeId(roomId)}${rest}`;
  return {
    getAccount,
    list: () => requestJson<{ rooms: Room[] }>("/api/rooms").then(({ rooms }) => rooms),
    open: (roomId: string) => requestJson<RoomView>(at(roomId)),
    create: (title: string) => send<Room>("POST", "/api/rooms", { title }),
    configure: (roomId: string, title: string, auto: boolean) =>
      send<RoomView>("PUT", at(roomId), { title, auto }),
    addAi: (roomId: string, name: string, app: string) =>
      send<AiSeat>("POST", at(roomId, "/ais"), { name, app }),
    renewKey: (roomId: string, aiId: string) =>
      send<AiSeat>("POST", at(roomId, `/ais/${encodeId(aiId)}/key`)),
    removeAi: (roomId: string, aiId: string) =>
      send<RoomView>("DELETE", at(roomId, `/ais/${encodeId(aiId)}`)),
    act: (roomId: string, act: OwnerAct) => send<RoomView>("POST", at(roomId, "/act"), act),
    readPost: (roomId: string, seq: number) => requestJson<Post>(at(roomId, `/posts/${seq}`)),
  };
}
