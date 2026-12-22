import { type FormEvent, useState } from "react";
import {
  type ForumPreset,
  type Participant,
  type VenueTheme,
  validateLineupDiversity,
} from "../protocol/forum";
import { Dialog } from "./Dialog";
import { DEFAULT_PARTICIPANTS, LineupEditor } from "./LineupEditor";
import { VenuePicker } from "./VenuePicker";

interface SessionCreatorModalProps {
  presets: readonly ForumPreset[];
  busy: boolean;
  renderPreview: (venue: VenueTheme) => Promise<string>;
  onClose: () => void;
  /** 성공하면 true. 실패하면 입력한 내용을 그대로 둔다. */
  onCreate: (input: {
    topic: string;
    presetId?: string;
    venueTheme: VenueTheme;
    participants: Participant[];
  }) => Promise<boolean>;
}

export function SessionCreatorModal(props: SessionCreatorModalProps) {
  const { presets, busy, renderPreview, onClose, onCreate } = props;
  const [preset, setPreset] = useState<ForumPreset | undefined>(presets[0]);
  const [topic, setTopic] = useState(preset?.topic ?? "");
  const [venueTheme, setVenueTheme] = useState<VenueTheme>(preset?.venue_theme ?? "hd2d_hall");
  const [participants, setParticipants] = useState(preset?.participants ?? DEFAULT_PARTICIPANTS);

  const lineupError = validateLineupDiversity(participants);
  const canSubmit = topic.trim() !== "" && lineupError === null && !busy;

  const choosePreset = (next: ForumPreset) => {
    setPreset(next);
    setTopic(next.topic);
    setVenueTheme(next.venue_theme ?? venueTheme);
    setParticipants(next.participants);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    const input = { topic: topic.trim(), presetId: preset?.id, venueTheme, participants };
    if (await onCreate(input)) onClose();
  };

  return (
    <Dialog
      title="새 포럼"
      onClose={onClose}
      actions={
        <button
          type="submit"
          form="new-forum"
          disabled={!canSubmit}
          className="btn btn-primary min-w-32"
        >
          {busy ? "만드는 중" : "포럼 만들기"}
        </button>
      }
    >
      <form id="new-forum" onSubmit={submit} className="flex flex-col gap-5">
        {presets.length > 0 ? (
          <fieldset>
            <legend className="panel-title">추천 주제</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {presets.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={preset?.id === item.id}
                  onClick={() => choosePreset(item)}
                  className="btn h-auto flex-col items-start gap-0.5 py-2 text-left whitespace-normal"
                >
                  <span className="text-sm font-semibold text-white">{item.title}</span>
                  <span className="hint line-clamp-2">{item.description}</span>
                </button>
              ))}
            </div>
          </fieldset>
        ) : null}
        <label className="flex flex-col gap-2">
          <span className="panel-title">토론 주제</span>
          <input
            value={topic}
            onChange={(event) => {
              setTopic(event.target.value);
              setPreset(undefined);
            }}
            placeholder="예: AI가 코드 리뷰를 대신하면 개발자는 무엇을 할까?"
            aria-describedby="topic-help"
            className="field"
          />
          {topic.trim() ? null : (
            <span id="topic-help" className="text-xs text-rose-300">
              주제를 적으면 포럼을 만들 수 있습니다.
            </span>
          )}
        </label>
        <VenuePicker value={venueTheme} renderPreview={renderPreview} onChange={setVenueTheme} />
        <details className="panel" open={lineupError ? true : undefined}>
          <summary className="panel-title cursor-pointer">참여자 {participants.length}명</summary>
          {lineupError ? (
            <p role="alert" className="mt-2 text-xs text-rose-300">
              서로 다른 관점을 가진 토론자가 두 명 이상 필요합니다.
            </p>
          ) : null}
          <LineupEditor participants={participants} onChange={setParticipants} />
        </details>
      </form>
    </Dialog>
  );
}
