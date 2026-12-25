import type { StageEvent } from "../protocol/forum";
import { SpeakerLine } from "./SpeakerLine";

interface TranscriptListProps {
  events: readonly StageEvent[];
  speakerName: (id: string) => string;
  replayEventId: string | null;
  onSelectReplay: (eventId: string) => void;
}

/** 발언 기록이자 다시 보기 목록. 누르면 무대가 그 순간으로 돌아간다. */
export function TranscriptList(props: TranscriptListProps) {
  const { events, replayEventId } = props;
  if (events.length === 0) {
    return (
      <p className="card py-10 text-center text-[0.9375rem] text-muted">
        발언이 시작되면 순서대로 기록해요.
      </p>
    );
  }
  return (
    <>
      <p className="hint mb-2 px-1">발언을 누르면 무대에서 다시 볼 수 있어요.</p>
      <ol className="flex flex-col gap-2">
        {events.map((event) => (
          <li key={event.id}>
            <button
              type="button"
              aria-pressed={replayEventId === event.id}
              onClick={() => props.onSelectReplay(event.id)}
              className="choice w-full rounded-3xl p-4 sm:p-5"
            >
              <SpeakerLine name={props.speakerName(event.speaker_id)} act={event.speech_act} />
              <span className="mt-2.5 block text-[0.9375rem] leading-[1.7] text-label">
                {event.body}
              </span>
              {event.inner_thought ? (
                <span className="mt-3 block border-l-2 border-line pl-3 text-sm leading-relaxed text-muted">
                  <b className="font-semibold">속마음</b> {event.inner_thought}
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}
