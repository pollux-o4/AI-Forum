import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AccountLink } from "./hud/AccountLink";
import { Notice } from "./hud/Notice";
import { later } from "./later";
import { EXAMPLE_APP, isOverdue, type RoomView } from "./protocol/room";
import type { OpenDialog } from "./RoomDialogs";
import { AiStrip } from "./room/AiStrip";
import { AskCard } from "./room/AskCard";
import { QuietLine } from "./room/QuietLine";
import { RoomBar } from "./room/RoomBar";
import { RoomComposer } from "./room/RoomComposer";
import { recipientsOf } from "./room/recipients";
import { connectToRooms, type RoomConnection } from "./roomConnection";
import { LOBBY, loginHref, NEW } from "./screens";
import { useRooms } from "./useRooms";
import { useTitle } from "./useTitle";

/** 내 PC의 AI에게는 방을 만들지 않고 묻기만 하면 된다. */
const ASK = `${LOBBY}${NEW}`;

const loadOnDemand = () => import("./room/onDemand");
const RoomDialogs = later(() => loadOnDemand().then((m) => m.RoomDialogs));
const AwaitConnect = later(() => loadOnDemand().then((m) => m.AwaitConnect));
const FirstAsks = later(() => loadOnDemand().then((m) => m.FirstAsks));
const RoomStart = later(() => loadOnDemand().then((m) => m.RoomStart));

const MAX_AIS = 6;
const MINUTE = 60_000;
const NEAR_END_PX = 120;
/** 머리글(--bar-height)의 높이. */
const BAR_PX = 72;

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), MINUTE);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/**
 * 채팅처럼 맨 아래를 보고 있을 때만 새 내용을 따라간다. 위를 읽는 중에는 화면을 옮기지 않는다.
 * 마지막 요청이 화면보다 길면 그 처음에 맞춘다. 끝을 보여 주면 지금 상태가 위로 가려진다.
 */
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
    if (!atEnd.current) return;
    const last = document.querySelector("[data-ask]:last-child");
    const { scrollHeight, clientHeight } = document.documentElement;
    const top = last ? last.getBoundingClientRect().top + window.scrollY - BAR_PX : scrollHeight;
    window.scrollTo({ top: Math.min(top, scrollHeight - clientHeight) });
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
  const [open, setOpen] = useState<OpenDialog | null>(() =>
    window.location.hash === NEW ? { kind: "new" } : null,
  );
  const now = useNow();
  const followEnd = useFollowEnd(view);

  const ais = view?.ais ?? [];
  const asks = view?.asks ?? [];
  const waiting = asks.filter((ask) => ask.yours).length;
  const title = view?.room.title ?? "내 AI 방";
  useTitle(title, waiting);

  // 첫 화면이 그려진 뒤 미리 받아, 누르면 창이 바로 열린다.
  useEffect(() => RoomDialogs.preload(), []);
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
  const own = Boolean(account?.pc);
  const real = ais.some((ai) => ai.app !== EXAMPLE_APP);

  return (
    <div className="flex min-h-dvh flex-col">
      <RoomBar
        rooms={rooms ?? []}
        activeId={view?.room.id ?? ""}
        syncNotice={desk.sync === "reconnecting" ? "재연결 중" : undefined}
        onSelect={desk.openRoom}
        newLabel={own ? "새 질문" : "새 방 만들기"}
        onNewRoom={() => (own ? window.location.assign(ASK) : setOpen({ kind: "new" }))}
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
              now={now}
              onCall={ais.length < MAX_AIS ? () => setOpen({ kind: "call" }) : undefined}
              onOpen={({ id }) => setOpen({ kind: "ai", id })}
            />
            {real && keepHref ? (
              <QuietLine text="이 방은 현재 기기에만 저장돼요.">
                <a href={keepHref} className="btn btn-plain text-label">
                  계정에 저장
                </a>
              </QuietLine>
            ) : null}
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
                    fileHref={desk.fileHref}
                  />
                ))}
              </ol>
            ) : ais.every(({ state }) => state === "new") ? (
              <AwaitConnect ai={ais[0]} onOpen={() => setOpen({ kind: "ai", id: ais[0].id })} />
            ) : (
              <FirstAsks together={ais.length > 1} topics={desk.starters} onPick={setText} />
            )}
            {!real && asks.some(({ stage }) => stage === "closed") ? (
              <QuietLine text="내 AI는 실제로 조사하고 답해요.">
                <button
                  type="button"
                  onClick={() => setOpen({ kind: "call" })}
                  className="btn btn-plain text-accent"
                >
                  내 AI 초대
                </button>
              </QuietLine>
            ) : null}
          </>
        ) : rooms && (view || rooms.length === 0) ? (
          <RoomStart
            busy={busy}
            askHref={own ? ASK : undefined}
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
            ais={recipientsOf(ais, account?.ais ?? [], ais.length < MAX_AIS)}
            now={now}
            busy={busy}
            text={text}
            onTextChange={setText}
            onSend={async (body, to) => {
              followEnd();
              const seat = to?.outside ? await desk.bringAi(to.id) : null;
              if (to?.outside && !seat) return false;
              return desk.act({ kind: "ask", body, to: seat?.ai.id ?? to?.id });
            }}
          />
        </div>
      ) : null}

      {open ? (
        <RoomDialogs open={open} desk={desk} view={view} now={now} onClose={() => setOpen(null)} />
      ) : null}
    </div>
  );
}
