import { useCallback, useEffect, useRef, useState } from "react";
import type { Account } from "./protocol/account";
import {
  type AiSeat,
  EXAMPLE_APP,
  EXAMPLE_NAMES,
  mergeRoom,
  type OwnerAct,
  type Room,
  type RoomView,
} from "./protocol/room";
import type { RoomConnection } from "./roomConnection";
import { LiveSocket, liveUrl, type SyncConnectionState } from "./sync/liveSocket";
import { useAttempt } from "./useAttempt";
import { useNotice } from "./useNotice";

const FIRST_ROOM = "우리 방";

/** 방 목록과 열어 둔 방 하나. 서버는 바뀐 요청만 보내고, 놓친 것이 있으면 통째로 다시 받는다. */
export function useRooms({ client, openSocket, boot, address }: RoomConnection) {
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [view, setView] = useState<RoomView | null>(null);
  const [starters, setStarters] = useState<readonly string[]>([]);
  const [account, setAccount] = useState<Account | null>(null);
  const [sync, setSync] = useState<SyncConnectionState>("connecting");
  const { notice, setNotice, report } = useNotice();
  const [busy, attempt] = useAttempt(report);
  const current = useRef(roomId);
  current.current = roomId;
  const shown = useRef(view);

  /** 늦게 도착한 옛 상태가 새 상태를 덮지 않게 한다. */
  const accept = useCallback(
    (update: RoomView) => {
      const prev = shown.current;
      if (update.room.id !== current.current) return;
      if (prev?.room.id === update.room.id && prev.seq > update.seq) return;
      const next = mergeRoom(prev, update);
      if (!next) {
        client.open(update.room.id).then(accept, () => {});
        return;
      }
      shown.current = next;
      setView(next);
      setRooms(
        (prev) => prev?.map((room) => (room.id === next.room.id ? next.room : room)) ?? prev,
      );
    },
    [client],
  );

  useEffect(() => {
    (boot ?? Promise.resolve(null))
      .then((first) => first ?? client.boot())
      .then(({ account, rooms, starters }) => {
        const wanted = address.read();
        const found = rooms.find((room) => room.id === wanted);
        setAccount(account);
        setStarters(starters);
        setRooms(rooms);
        setRoomId((found ?? rooms[0])?.id ?? null);
        if (wanted && !found) setNotice("이 기기에서 접근할 수 없는 방이에요.");
      })
      .catch(report);
  }, [address, boot, client, report, setNotice]);

  useEffect(
    () =>
      address.watch(() => {
        const wanted = rooms?.find((room) => room.id === address.read());
        if (wanted) setRoomId(wanted.id);
      }),
    [address, rooms],
  );

  useEffect(() => {
    if (!roomId) return;
    address.write(roomId);
    const live = new LiveSocket({
      url: liveUrl(`/api/rooms/${roomId}/live`),
      open: openSocket,
      onMessage: (raw) => accept(JSON.parse(raw) as RoomView),
      onStateChange: setSync,
    });
    live.connect();
    return () => live.dispose();
  }, [accept, address, openSocket, roomId]);

  const change = async (call: (id: string) => Promise<RoomView>): Promise<boolean> => {
    if (!roomId) return false;
    const next = await attempt(() => call(roomId));
    if (next) accept(next);
    return next !== null;
  };
  const makeRoom = async (title: string): Promise<string> => {
    const room = await client.create(title);
    current.current = room.id;
    setRooms((prev) => [room, ...(prev ?? [])]);
    setRoomId(room.id);
    return room.id;
  };
  /** 다른 화면에서 연결했거나 그 사이 접속한 AI를 따라잡는다. 못 읽어도 하던 일은 이어진다. */
  const refreshAis = () =>
    client.listAis().then(
      (ais) => setAccount((prev) => prev && { ...prev, ais }),
      () => {},
    );
  const seat = async (call: (id: string) => Promise<AiSeat>): Promise<AiSeat | null> => {
    const made = await attempt(async () => call(current.current ?? (await makeRoom(FIRST_ROOM))));
    if (made) accept(made.room);
    return made;
  };

  return {
    rooms,
    view: view?.room.id === roomId ? view : null,
    starters,
    account,
    sync,
    busy,
    notice,
    setNotice,
    openRoom: setRoomId,
    /** 서버는 누가 볼 때 밀린 기다림을 정리한다. 켜 둔 화면도 보는 사람이다. */
    refresh: () => {
      if (roomId) client.open(roomId).then(accept, () => {});
    },
    createRoom: async (title: string) => (await attempt(() => makeRoom(title))) !== null,
    configure: (title: string, auto: boolean) => change((id) => client.configure(id, title, auto)),
    callAi: async (name: string, app: string) => {
      const added = await seat((id) => client.addAi(id, name, app));
      if (added) void refreshAis();
      return added;
    },
    bringAi: (companion: string) => seat((id) => client.bringAi(id, companion)),
    renewAi: (companion: string) => attempt(() => client.renewAi(companion)),
    refreshAis,
    removeAi: (aiId: string) => change((id) => client.removeAi(id, aiId)),
    showExample: async () => {
      for (const name of EXAMPLE_NAMES) {
        if (!(await seat((id) => client.addAi(id, name, EXAMPLE_APP)))) return;
      }
    },
    act: (act: OwnerAct) => change((id) => client.act(id, act)),
    readPost: (seq: number) => attempt(() => client.readPost(current.current ?? "", seq)),
    fileHref: (seq: number, index: number) => client.fileHref(roomId ?? "", seq, index),
  };
}
