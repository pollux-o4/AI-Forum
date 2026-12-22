import { PARTICIPANT_ROLES, type Participant, type ParticipantRole } from "../protocol/forum";
import { ROLE_LABELS } from "../protocol/labels";

const makePanelist = (id: string, name: string, domain: string, lens: string): Participant => ({
  id,
  name,
  role: "guest_panelist",
  perspective: { domain, lens, provocation_level: 60 },
});

export const DEFAULT_PARTICIPANTS: Participant[] = [
  makePanelist("speaker-a", "박도윤", "경제 · 정책", "효율성과 비용 최적화"),
  makePanelist("speaker-b", "김서연", "윤리 · 사회", "장기적 신뢰와 형평성"),
];

const nextGuestId = (participants: readonly Participant[]): string => {
  let n = participants.length + 1;
  while (participants.some((p) => p.id === `guest-${n}`)) n += 1;
  return `guest-${n}`;
};

export function LineupEditor({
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
            aria-label={`${participant.name || "이름 없는 참여자"} 빼기`}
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
