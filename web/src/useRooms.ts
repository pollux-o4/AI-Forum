import { useCallback, useEffect, useRef, useState } from "react";
import type { Account } from "./protocol/account";
import {
  type AiSeat,
  EXAMPLE_APP,
  EXAMPLE_NAMES,
  type OwnerAct,
  type Room,
  type RoomView,
} from "./protocol/room";
import type { RoomConnection } from "./roomConnection";
import { formatKoreanError } from "./sessionErrors";
import { LiveSocket, liveUrl, type SyncConnectionState } from "./sync/liveSocket";

const FIRST_ROOM = "우리 방";
const NOTICE_MS = 6000;

/** 방 목록과 열어 둔 방 하나. 방의 상태는 서버가 통째로 보내므로 합치지 않고 새 것으로 바꾼다. */
export function useRooms({ client, openSocket, address }: RoomConnection) {
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [view, setView] = useState<RoomView | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [sync, setSync] = useState<SyncConnectionState>("connecting");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const current = useRef(roomId);
  current.current = roomId;
  const shown = useRef(view);

  const report = useCallback((err: unknown) => setNotice(formatKoreanError(err)), []);
  /** 늦게 도착한 옛 상태가 새 상태를 덮지 않게 한다. */
  const accept = useCallback((next: RoomView) => {
    const prev = shown.current;
    if (next.room.id !== current.current) return;
    if (prev?.room.id === next.room.id && prev.seq > next.seq) return;
    shown.current = next;
    setView(next);
    setRooms((prev) => prev?.map((room) => (room.id === next.room.id ? next.room : room)) ?? prev);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    client.getAccount().then(setAccount).catch(report);
    client
      .list()
      .then((list) => {
        const wanted = address.read();
        setRooms(list);
        setRoomId((list.find((room) => room.id === wanted) ?? list[0])?.id ?? null);
        if (wanted && !list.some((room) => room.id === wanted)) {
          setNotice("이 기기에서는 볼 수 없는 방입니다.");
        }
      })
      .catch(report);
  }, [address, client, report]);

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

  /** 요청 하나를 보내고 성공했는지 알린다. 실패하면 이유를 띄우고 적던 글은 부품이 지킨다. */
  const attempt = async <T>(call: () => Promise<T>): Promise<T | null> => {
    setBusy(true);
    try {
      return await call();
    } catch (err) {
      report(err);
      return null;
    } finally {
      setBusy(false);
    }
  };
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
  const seat = async (call: (id: string) => Promise<AiSeat>): Promise<AiSeat | null> => {
    const made = await attempt(async () => call(current.current ?? (await makeRoom(FIRST_ROOM))));
    if (made) accept(made.room);
    return made;
  };

  return {
    rooms,
    view: view?.room.id === roomId ? view : null,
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
    callAi: (name: string, app: string) => seat((id) => client.addAi(id, name, app)),
    renewKey: (aiId: string) => seat((id) => client.renewKey(id, aiId)),
    removeAi: (aiId: string) => change((id) => client.removeAi(id, aiId)),
    showExample: async () => {
      for (const name of EXAMPLE_NAMES) {
        if (!(await seat((id) => client.addAi(id, name, EXAMPLE_APP)))) return;
      }
    },
    act: (act: OwnerAct) => change((id) => client.act(id, act)),
    readPost: (seq: number) =>
      attempt(() => client.readPost(current.current ?? "", seq)).then((post) => post?.body ?? null),
  };
}
