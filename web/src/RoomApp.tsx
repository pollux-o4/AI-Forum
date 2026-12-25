import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AccountLink } from "./hud/AccountLink";
import { Notice } from "./hud/Notice";
import { EXAMPLE_APP, isOverdue, type RoomView } from "./protocol/room";
import { AiDialog } from "./room/AiDialog";
import { AiStrip } from "./room/AiStrip";
import { AskCard } from "./room/AskCard";
import { CallAiDialog } from "./room/CallAiDialog";
import { FirstAsks } from "./room/FirstAsks";
import { KeepLine } from "./room/KeepLine";
import { RoomBar } from "./room/RoomBar";
import { RoomComposer } from "./room/RoomComposer";
import { RoomSettings } from "./room/RoomSettings";
import { RoomStart } from "./room/RoomStart";
import { connectToRooms, type RoomConnection } from "./roomConnection";
import { loginHref, NEW } from "./screens";
import { useRooms } from "./useRooms";
import { useTitle } from "./useTitle";

const MAX_AIS = 6;
const MINUTE = 60_000;
const NEAR_END_PX = 120;

type Open = { kind: "call" | "settings" | "new" } | { kind: "ai"; id: string } | null;

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), MINUTE);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** 채팅처럼 맨 아래를 보고 있을 때만 새 내용을 따라간다. 위를 읽는 중에는 화면을 옮기지 않는다. */
function useFollowEnd(view: RoomView | null) {
  const atEnd = useRef(true);
  useEffect(() => {
    const note = () => {
      const { scrollHeight, clientHeight, scrollTop } = document.documentElement;
      atEnd.current = scrollHeight - clientHeight - scrollTop < NEAR_END_PX;
    };
    window.addEventListener("scroll", note, { passive: true });
    return () => window.removeEventListener("scroll", note);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 내용이 바뀔 때마다 다시 맞춘다.
  useLayoutEffect(() => {
    if (atEnd.current) window.scrollTo({ top: document.documentElement.scrollHeight });
  }, [view]);
  return () => {
    atEnd.current = true;
  };
}

/** connect는 화면이 사는 동안 바뀌지 않는 함수여야 한다. */
export function RoomApp({ connect = connectToRooms }: { connect?: () => RoomConnection }) {
  const connection = useMemo(connect, [connect]);
  const desk = useRooms(connection);
  const { view, busy, rooms, account } = desk;
  const [open, setOpen] = useState<Open>(() =>
    window.location.hash === NEW ? { kind: "new" } : null,
  );
  const now = useNow();
  const followEnd = useFollowEnd(view);

  const ais = view?.ais ?? [];
  const asks = view?.asks ?? [];
  const waiting = asks.filter((ask) => ask.yours).length;
  const title = view?.room.title ?? "내 AI 방";
  useTitle(title, waiting);

  const close = () => setOpen(null);
  const selected = open?.kind === "ai" ? ais.find((ai) => ai.id === open.id) : undefined;
  const { origin } = window.location;
  const roomId = view?.room.id ?? "";
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const text = drafts[roomId] ?? "";
  const setText = (next: string) => setDrafts((prev) => ({ ...prev, [roomId]: next }));
  const overdue = isOverdue(view, now);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 시각이 바뀔 때만 다시 묻는다.
  useEffect(() => {
    if (overdue) desk.refresh();
  }, [overdue, now]);
  /** 아직 이 기기에만 있으면 로그인으로 가는 길. */
  const keepHref = account && !account.kept && account.sign_in.length > 0 ? loginHref() : undefined;
  const real = ais.some((ai) => ai.app !== EXAMPLE_APP);

  return (
    <div className="flex min-h-dvh flex-col">
      <RoomBar
        rooms={rooms ?? []}
        activeId={view?.room.id ?? ""}
        syncNotice={desk.sync === "reconnecting" ? "재연결 중" : undefined}
        onSelect={desk.openRoom}
        onNewRoom={() => setOpen({ kind: "new" })}
        onOpenSettings={() => setOpen({ kind: "settings" })}
        account={<AccountLink account={account} />}
      />
      {desk.notice ? <Notice message={desk.notice} onClose={() => desk.setNotice(null)} /> : null}
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 pb-6">
        {ais.length > 0 ? (
          <>
            <h1 className="sr-only">{title}</h1>
            <AiStrip
              ais={ais}
              onCall={ais.length < MAX_AIS ? () => setOpen({ kind: "call" }) : undefined}
              onOpen={({ id }) => setOpen({ kind: "ai", id })}
            />
            {real && keepHref ? <KeepLine href={keepHref} /> : null}
            {asks.length > 0 ? (
              <ol key={roomId} className="mt-auto flex flex-col gap-6">
                {asks.map((ask) => (
                  <AskCard
                    key={ask.seq}
                    ask={ask}
                    ais={ais}
                    names={view?.names ?? {}}
                    waits={view?.waits[ask.seq] ?? []}
                    due={view?.due[ask.seq]}
                    busy={busy}
                    now={now}
                    onAct={desk.act}
                    onRead={desk.readPost}
                  />
                ))}
              </ol>
            ) : (
              <FirstAsks together={ais.length > 1} onPick={setText} />
            )}
          </>
        ) : rooms && (view || rooms.length === 0) ? (
          <RoomStart
            busy={busy}
            onCall={() => setOpen({ kind: "call" })}
            onExample={() => void desk.showExample()}
            signInHref={keepHref}
          />
        ) : null}
      </main>
      {ais.length > 0 ? (
        <div className="sticky bottom-0 z-20 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <RoomComposer
            key={roomId}
            ais={ais}
            busy={busy}
            text={text}
            onTextChange={setText}
            onSend={(body, to) => {
              followEnd();
              return desk.act({ kind: "ask", body, to });
            }}
          />
        </div>
      ) : null}

      {open?.kind === "call" ? (
        <CallAiDialog ais={ais} busy={busy} origin={origin} onCall={desk.callAi} onClose={close} />
      ) : null}
      {selected ? (
        <AiDialog
          ai={selected}
          busy={busy}
          now={now}
          origin={origin}
          onRenew={() => desk.renewKey(selected.id)}
          onRemove={() => void desk.removeAi(selected.id).then((left) => left && close())}
          onClose={close}
        />
      ) : null}
      {open?.kind === "settings" && view ? (
        <RoomSettings room={view.room} busy={busy} onSave={desk.configure} onClose={close} />
      ) : null}
      {open?.kind === "new" ? (
        <RoomSettings busy={busy} onSave={desk.createRoom} onClose={close} />
      ) : null}
    </div>
  );
}
