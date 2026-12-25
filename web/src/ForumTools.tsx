import { useEffect, useState } from "react";
import { ForumIntro } from "./hud/ForumIntro";
import { PointBoard } from "./hud/PointBoard";
import { Tabs } from "./hud/Tabs";
import { TranscriptList } from "./hud/TranscriptList";
import type { JoinPanelProps } from "./JoinPanel";
import { later } from "./later";

const JoinPanel = later(() => import("./JoinPanel").then((m) => m.JoinPanel));

type Tab = "summary" | "transcript" | "join";

interface ForumToolsProps extends JoinPanelProps {
  replayId: string | null;
  onReplay: (id: string | null) => void;
}

/** 무대 옆의 탭. 시작 전에는 앞으로 일어날 일만 알려 준다(FORUM-013). */
export function ForumTools({ replayId, onReplay, ...join }: ForumToolsProps) {
  const { forum, speakerName } = join;
  const { snapshot, mine } = forum;
  const session = snapshot?.session;
  const [tab, setTab] = useState<Tab>("summary");

  // 첫 화면이 그려진 뒤 미리 받아, 탭을 누르면 바로 보인다.
  useEffect(() => {
    if (session?.id) JoinPanel.preload();
  }, [session?.id]);

  if (!session) return null;
  const events = snapshot.stage_events ?? [];
  const ended = session.status === "completed";
  const points = snapshot.points ?? [];
  const intro = (
    <ForumIntro
      blueprint={session.blueprint}
      carried={(snapshot.frame ?? session.frame)?.carried}
    />
  );
  const replay = (id: string) => onReplay(id === replayId ? null : id);

  return (
    <aside className="holds-scroll min-w-0 lg:col-span-5">
      {session.status === "draft" ? (
        intro
      ) : (
        <Tabs<Tab>
          label="포럼 내용"
          tabs={[
            { id: "summary", label: "요약" },
            { id: "transcript", label: "기록" },
            { id: "join", label: mine ? "참여" : "질문" },
          ]}
          active={tab}
          onChange={setTab}
        >
          {tab === "summary" && points.length === 0 && !ended ? (
            intro
          ) : tab === "summary" ? (
            <PointBoard
              points={points}
              ended={ended}
              carried={(snapshot.frame ?? session.frame)?.carried}
              currentId={events.at(-1)?.issue_id}
              nameOf={speakerName}
              eventOf={(point) => events.find((event) => event.seq === point.seq)?.id}
              replayId={replayId}
              onReplay={replay}
            />
          ) : tab === "transcript" ? (
            <TranscriptList
              events={events}
              speakerName={speakerName}
              replayEventId={replayId}
              onSelectReplay={replay}
            />
          ) : (
            <JoinPanel {...join} />
          )}
        </Tabs>
      )}
    </aside>
  );
}
