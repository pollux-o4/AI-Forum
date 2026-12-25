import { lazy, Suspense, useEffect, useState } from "react";
import { PointBoard } from "./hud/PointBoard";
import { Tabs } from "./hud/Tabs";
import { TranscriptList } from "./hud/TranscriptList";
import type { Guest } from "./protocol/account";
import type { VenueTheme } from "./protocol/forum";
import { QaBoard } from "./qa/QaBoard";
import { mcpAddress } from "./sessionUrl";
import type { useForumSession } from "./useForumSession";

const loadTools = () => import("./ToolsPanel");
const ToolsPanel = lazy(() => loadTools().then((m) => ({ default: m.ToolsPanel })));

const TABS = [
  { id: "qa", label: "질문" },
  { id: "points", label: "쟁점" },
  { id: "transcript", label: "발언 기록" },
  { id: "tools", label: "진행 도구" },
] as const;
type Tab = (typeof TABS)[number]["id"];
type Forum = ReturnType<typeof useForumSession>;

/** 손님은 도구를 열 때와 발언이 늘 때만 확인한다. 따로 되풀이해 묻지 않는다. */
function useGuests({ snapshot, mine, listGuests }: Forum, shown: boolean): readonly Guest[] {
  const [guests, setGuests] = useState<{ forum: string; list: readonly Guest[] } | null>(null);
  const forum = snapshot?.session.id;
  const spoken = snapshot?.stage_events?.length ?? 0;
  // biome-ignore lint/correctness/useExhaustiveDependencies: 발언이 늘 때마다 다시 읽는다.
  useEffect(() => {
    if (!shown || !forum || !mine) return;
    let stale = false;
    listGuests(forum).then(
      (list) => !stale && setGuests({ forum, list }),
      () => {},
    );
    return () => {
      stale = true;
    };
  }, [shown, forum, spoken, listGuests, mine]);
  return guests?.forum === forum ? (guests?.list ?? []) : [];
}

interface ForumToolsProps {
  forum: Forum;
  venue: VenueTheme;
  onVenueChange: (venue: VenueTheme) => void;
  replayId: string | null;
  onReplay: (id: string | null) => void;
  speakerName: (id: string) => string;
  onCheer: () => void;
}

/** 무대 옆의 탭. 포럼을 바꿔도 보던 탭이 남도록 언제나 자리를 지킨다. */
export function ForumTools(props: ForumToolsProps) {
  const { forum, venue, replayId, speakerName } = props;
  const { snapshot, mine, busy } = forum;
  const session = snapshot?.session;
  const [tab, setTab] = useState<Tab>("qa");
  const [bookmarkedIds, setBookmarkedIds] = useState<ReadonlySet<string>>(new Set());
  const guests = useGuests(forum, tab === "tools");

  // 첫 화면이 그려진 뒤 미리 받아, 도구 탭을 열 때 빈 칸이 보이지 않는다.
  useEffect(() => {
    if (session?.id) void loadTools();
  }, [session?.id]);

  if (!session) return null;
  const events = snapshot.stage_events ?? [];
  const replay = (id: string) => props.onReplay(id === replayId ? null : id);
  const locked = session.status === "completed" || !mine;
  const toggleBookmark = (id: string) => {
    const next = new Set(bookmarkedIds);
    if (!next.delete(id)) next.add(id);
    setBookmarkedIds(next);
  };

  return (
    <aside className="holds-scroll min-w-0 lg:col-span-5">
      <Tabs
        label="포럼 도구"
        tabs={mine ? TABS : TABS.filter(({ id }) => id !== "tools")}
        active={tab}
        onChange={setTab}
      >
        {tab === "qa" ? (
          <QaBoard
            items={snapshot.qa_items ?? []}
            busy={busy}
            readOnly={!mine}
            speakerName={speakerName}
            onSubmitQuestion={forum.submitQuestion}
            onAddContribution={forum.addContribution}
            onUpvote={(id) => {
              props.onCheer();
              void forum.upvote(id);
            }}
            onMerge={forum.merge}
            onDefer={forum.defer}
            onRequestAnswer={forum.requestAnswer}
          />
        ) : tab === "points" ? (
          <PointBoard
            points={snapshot.points ?? []}
            carried={(snapshot.frame ?? session.frame)?.carried}
            currentId={session.status === "completed" ? undefined : events.at(-1)?.issue_id}
            nameOf={speakerName}
            eventOf={(point) => events.find((event) => event.seq === point.seq)?.id}
            replayId={replayId}
            onReplay={replay}
          />
        ) : tab === "transcript" ? (
          <TranscriptList
            events={events}
            speakerName={speakerName}
            bookmarkedIds={bookmarkedIds}
            replayEventId={replayId}
            onSelectReplay={replay}
            onToggleBookmark={toggleBookmark}
          />
        ) : (
          <Suspense fallback={null}>
            <ToolsPanel
              key={session.id}
              invite={{
                disabled: forum.account.working || locked,
                mcpUrl: mcpAddress(),
                guests,
                speakerName,
                onInvite: () => forum.invite(session.id),
              }}
              intervene={{
                venue,
                toneLevel: forum.toneLevel,
                disabled: busy || locked,
                onVenueChange: props.onVenueChange,
                onToneCommit: forum.setTone,
                onIntervene: forum.intervene,
                onInsertPhase: forum.insertPhase,
              }}
            />
          </Suspense>
        )}
      </Tabs>
    </aside>
  );
}
