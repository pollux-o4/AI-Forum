import { type FormEvent, useEffect, useState } from "react";
import {
  type ForumPreset,
  PARTICIPANT_ROLES,
  type Participant,
  type ParticipantRole,
  VENUE_CATALOG,
  type VenueTheme,
  validateLineupDiversity,
} from "../protocol/forum";
import { ROLE_LABELS } from "../protocol/labels";
import { Dialog } from "./Dialog";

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

const makePanelist = (id: string, name: string, domain: string, lens: string): Participant => ({
  id,
  name,
  role: "guest_panelist",
  perspective: { domain, lens, provocation_level: 60 },
});

const DEFAULT_PARTICIPANTS: Participant[] = [
  makePanelist("speaker-a", "박도윤", "경제 · 정책", "효율성과 비용 최적화"),
  makePanelist("speaker-b", "김서연", "윤리 · 사회", "장기적 신뢰와 형평성"),
];

const nextGuestId = (participants: readonly Participant[]): string => {
  let n = participants.length + 1;
  while (participants.some((p) => p.id === `guest-${n}`)) n += 1;
  return `guest-${n}`;
};

function VenuePicker({
  value,
  renderPreview,
  onChange,
}: {
  value: VenueTheme;
  renderPreview: SessionCreatorModalProps["renderPreview"];
  onChange: (venue: VenueTheme) => void;
}) {
  const [previews, setPreviews] = useState<Partial<Record<VenueTheme, string>>>({});
  useEffect(() => {
    let cancelled = false;
    for (const { id } of VENUE_CATALOG) {
      void renderPreview(id).then((url) => {
        if (!cancelled) setPreviews((prev) => ({ ...prev, [id]: url }));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [renderPreview]);

  return (
    <fieldset>
      <legend className="panel-title">무대 고르기</legend>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        {VENUE_CATALOG.map((venue) => (
          <label
            key={venue.id}
            className="cursor-pointer overflow-hidden rounded-xl border border-slate-700 bg-slate-900 has-checked:border-amber-400 has-checked:ring-2 has-checked:ring-amber-400/60 has-focus-visible:outline-2"
          >
            <input
              type="radio"
              name="venue"
              value={venue.id}
              checked={value === venue.id}
              onChange={() => onChange(venue.id)}
              className="sr-only"
            />
            <span className="block aspect-video bg-slate-800">
              {previews[venue.id] ? (
                <img src={previews[venue.id]} alt="" className="h-full w-full" />
              ) : null}
            </span>
            <span className="block px-3 py-2">
              <span className="block text-sm font-semibold text-white">{venue.name}</span>
              <span className="hint block">{venue.subtitle}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function LineupEditor({
  participants,
  onChange,
}: {
  participants: readonly Participant[];
  onChange: (participants: Participant[]) => void;
}) {
  const patch = (id: string, change: (p: Participant) => Participant) =>
    onChange(participants.map((p) => (p.id === id ? change(p) : p)));
  return (
    <div className="mt-3 flex flex-col gap-2">
      {participants.map((participant) => (
        <div key={participant.id} className="grid gap-2 sm:grid-cols-[1fr_8rem_1.4fr_auto]">
          <input
            value={participant.name}
            onChange={(event) => patch(participant.id, (p) => ({ ...p, name: event.target.value }))}
            aria-label="이름"
            className="field"
          />
          <select
            value={participant.role}
            onChange={(event) =>
              patch(participant.id, (p) => ({ ...p, role: event.target.value as ParticipantRole }))
            }
            aria-label="역할"
            className="field"
          >
            {PARTICIPANT_ROLES.map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ))}
          </select>
          <input
            value={participant.perspective.lens}
            onChange={(event) =>
              patch(participant.id, (p) => ({
                ...p,
                perspective: { ...p.perspective, lens: event.target.value },
              }))
            }
            placeholder="어떤 관점으로 말하나요?"
            aria-label="관점"
            className="field"
          />
          <button
            type="button"
            onClick={() => onChange(participants.filter((p) => p.id !== participant.id))}
            className="btn"
          >
            빼기
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() =>
          onChange([
            ...participants,
            makePanelist(
              nextGuestId(participants),
              `초청 패널 ${participants.length + 1}`,
              "융합",
              "",
            ),
          ])
        }
        className="btn"
      >
        참여자 추가
      </button>
    </div>
  );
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
            className="field"
          />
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
