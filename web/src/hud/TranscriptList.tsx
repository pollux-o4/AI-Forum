import type { StageEvent } from "../protocol/forum";
import { SPEECH_ACT_LABELS } from "../protocol/labels";

interface TranscriptListProps {
  events: readonly StageEvent[];
  speakerName: (id: string) => string;
  bookmarkedIds: ReadonlySet<string>;
  replayEventId: string | null;
  onSelectReplay: (eventId: string) => void;
  onToggleBookmark: (eventId: string) => void;
}

/** 발언 기록이자 다시 보기 목록. 누르면 무대가 그 순간으로 돌아간다. */
export function TranscriptList(props: TranscriptListProps) {
  const { events, bookmarkedIds, replayEventId } = props;
  if (events.length === 0) {
    return <p className="panel hint text-center">발언이 시작되면 여기에 차례로 기록됩니다.</p>;
  }
  return (
    <ol className="flex max-h-[640px] flex-col gap-2 overflow-y-auto">
      {events.map((event) => {
        const bookmarked = bookmarkedIds.has(event.id);
        const replaying = replayEventId === event.id;
        return (
          <li
            key={event.id}
            className={`panel flex items-start gap-2 ${replaying ? "border-amber-400" : ""}`}
          >
            <button
              type="button"
              aria-pressed={replaying}
              onClick={() => props.onSelectReplay(event.id)}
              className="min-w-0 flex-1 cursor-pointer text-left"
            >
              <span className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-white">
                {props.speakerName(event.speaker_id)}
                <span className="chip">{SPEECH_ACT_LABELS[event.speech_act]}</span>
              </span>
              <span className="mt-1 block text-sm leading-relaxed text-slate-200">
                {event.body}
              </span>
              {event.inner_thought ? (
                <span className="hint mt-1 block">속마음: {event.inner_thought}</span>
              ) : null}
            </button>
            <button
              type="button"
              aria-label="북마크"
              aria-pressed={bookmarked}
              onClick={() => props.onToggleBookmark(event.id)}
              className="btn btn-icon"
            >
              {bookmarked ? "★" : "☆"}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
