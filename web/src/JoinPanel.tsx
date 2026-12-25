import { QaBoard } from "./qa/QaBoard";
import { mcpAddress } from "./sessionUrl";
import type { ToolsProps } from "./ToolsPanel";
import { ToolsPanel } from "./ToolsPanel";
import { Fold } from "./ui/Fold";
import type { useForumSession } from "./useForumSession";

export interface JoinPanelProps extends Pick<ToolsProps["intervene"], "venue" | "onVenueChange"> {
  forum: ReturnType<typeof useForumSession>;
  speakerName: (id: string) => string;
  onCheer: () => void;
}

/** 말을 보태는 곳. 드물게 쓰는 진행 설정은 접어 둔다. */
export function JoinPanel({ forum, venue, speakerName, ...on }: JoinPanelProps) {
  const { snapshot, mine, busy } = forum;
  if (!snapshot) return null;
  const { session } = snapshot;
  return (
    <div className="flex flex-col gap-3">
      <QaBoard
        items={snapshot.qa_items ?? []}
        busy={busy}
        answeringId={forum.answeringId}
        readOnly={!mine}
        speakerName={speakerName}
        onSay={forum.say}
        onAddContribution={forum.addContribution}
        onUpvote={(id) => {
          on.onCheer();
          void forum.upvote(id);
        }}
        onMerge={forum.merge}
        onDefer={forum.defer}
        onRequestAnswer={forum.requestAnswer}
      />
      {mine && session.status !== "completed" ? (
        <>
          <p className="hint px-1">무대의 연사를 누르면 발언이나 반론을 요청할 수 있어요.</p>
          <Fold key={session.id} title="진행 설정">
            <ToolsPanel
              spoken={snapshot.stage_events?.length ?? 0}
              listGuests={() => forum.listGuests(session.id)}
              invite={{
                disabled: forum.account.working,
                mcpUrl: mcpAddress(),
                speakerName,
                onInvite: () => forum.invite(session.id),
              }}
              intervene={{
                venue,
                toneLevel: forum.toneLevel,
                disabled: busy,
                onVenueChange: on.onVenueChange,
                onToneCommit: forum.setTone,
                onSummonGuest: forum.summonGuest,
                onInsertPhase: forum.insertPhase,
              }}
            />
          </Fold>
        </>
      ) : null}
    </div>
  );
}
