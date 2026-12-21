import { useEffect, useState } from "react";
import {
  type ForumPreset,
  type Participant,
  type ParticipantRole,
  validateLineupDiversity,
} from "../protocol/forum";

interface SessionCreatorModalProps {
  open: boolean;
  presets: readonly ForumPreset[];
  initialTopic?: string;
  onClose: () => void;
  onCreate: (input: { topic: string; presetId?: string; participants: Participant[] }) => void;
}

const DEFAULT_PARTICIPANTS: Participant[] = [
  {
    id: "speaker-a",
    name: "박도윤",
    role: "presenter",
    perspective: {
      domain: "경제 · 정책",
      lens: "효율성과 비용 최적화",
      stance: "속도 중시",
      provocation_level: 55,
    },
  },
  {
    id: "speaker-b",
    name: "김서연",
    role: "guest_panelist",
    perspective: {
      domain: "윤리 · 사회",
      lens: "장기적 신뢰와 형평성",
      stance: "신중론",
      provocation_level: 65,
    },
  },
];

export function SessionCreatorModal({
  open,
  presets,
  initialTopic = "",
  onClose,
  onCreate,
}: SessionCreatorModalProps) {
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(presets[0]?.id ?? null);
  const [topic, setTopic] = useState(initialTopic || presets[0]?.topic || "");
  const [participants, setParticipants] = useState<Participant[]>(
    presets[0]?.participants ? [...presets[0].participants] : DEFAULT_PARTICIPANTS,
  );
  const [showLineup, setShowLineup] = useState(false);

  useEffect(() => {
    if (open && initialTopic) {
      setSelectedPresetId(null);
      setTopic(initialTopic);
    }
  }, [open, initialTopic]);

  if (!open) {
    return null;
  }

  const diversityError = validateLineupDiversity(participants);
  const canSubmit = topic.trim().length > 0 && diversityError === null;

  const handleSelectPreset = (preset: ForumPreset) => {
    setSelectedPresetId(preset.id);
    setTopic(preset.topic);
    setParticipants(preset.participants.map((p) => ({ ...p, perspective: { ...p.perspective } })));
  };

  const handleUpdateParticipant = (index: number, patch: Partial<Participant>) => {
    setParticipants((prev) => prev.map((p, idx) => (idx === index ? { ...p, ...patch } : p)));
  };

  const handleUpdateLens = (index: number, lens: string) => {
    setParticipants((prev) =>
      prev.map((p, idx) => (idx === index ? { ...p, perspective: { ...p.perspective, lens } } : p)),
    );
  };

  const handleAddParticipant = () => {
    const id = `guest-${participants.length + 1}`;
    setParticipants((prev) => [
      ...prev,
      {
        id,
        name: `초청 패널 ${prev.length + 1}`,
        role: "guest_panelist",
        perspective: {
          domain: "융합",
          lens: "",
          provocation_level: 50,
        },
      },
    ]);
  };

  const handleRemoveParticipant = (index: number) => {
    setParticipants((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = () => {
    if (!canSubmit) {
      return;
    }
    onCreate({
      topic: topic.trim(),
      presetId: selectedPresetId ?? undefined,
      participants,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="새 포럼 개설"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-950 p-5 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white">새 포럼 개설</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              추천 프리셋을 고르거나 1줄 주제를 입력해 즉시 의정 포럼을 시작합니다.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="cursor-pointer rounded-lg border border-slate-800 px-2.5 py-1 text-xs text-slate-400 hover:border-slate-600 hover:text-white"
          >
            ✕
          </button>
        </div>

        <div className="mt-4">
          <label htmlFor="forum-topic-input" className="text-xs font-medium text-slate-300">
            포럼 주제
          </label>
          <input
            id="forum-topic-input"
            type="text"
            value={topic}
            onChange={(e) => {
              setTopic(e.target.value);
              setSelectedPresetId(null);
            }}
            placeholder="예: AI 에이전트가 코드 리뷰를 대체할 때 개발자의 핵심 역할은?"
            className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400/70 focus:outline-none"
          />
        </div>

        {presets.length > 0 ? (
          <div className="mt-4">
            <div className="text-xs font-medium text-slate-300">추천 프리셋</div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {presets.map((preset) => {
                const isSelected = selectedPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className={`cursor-pointer rounded-xl border p-3 text-left transition-colors ${
                      isSelected
                        ? "border-amber-400 bg-amber-400/10"
                        : "border-slate-800 bg-slate-900/70 hover:border-slate-600"
                    }`}
                  >
                    <div className="text-xs font-semibold text-white">{preset.title}</div>
                    <p className="mt-1 line-clamp-2 text-[11px] text-slate-400">
                      {preset.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
          <button
            type="button"
            onClick={() => setShowLineup((prev) => !prev)}
            className="flex w-full cursor-pointer items-center justify-between text-xs font-medium text-slate-200"
          >
            <span>참여자 라인업 커스터마이즈 ({participants.length}명)</span>
            <span className="text-amber-300">{showLineup ? "접기 ▲" : "펼치기 ▼"}</span>
          </button>

          <div
            className={`mt-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
              diversityError
                ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
                : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
            }`}
          >
            {diversityError
              ? `다양성 검증 실패: ${diversityError}`
              : "다양성 검증 통과: 서로 다른 시각을 가진 토론자 2인 이상 확인됨"}
          </div>

          {showLineup ? (
            <div className="mt-3 space-y-2">
              {participants.map((participant, idx) => (
                <div
                  key={participant.id}
                  className="grid gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 sm:grid-cols-[1fr_140px_1fr_auto]"
                >
                  <input
                    type="text"
                    value={participant.name}
                    onChange={(e) => handleUpdateParticipant(idx, { name: e.target.value })}
                    placeholder="이름"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                  />
                  <select
                    value={participant.role}
                    onChange={(e) =>
                      handleUpdateParticipant(idx, { role: e.target.value as ParticipantRole })
                    }
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                  >
                    <option value="keynote_speaker">기조연설자</option>
                    <option value="presenter">발표자</option>
                    <option value="guest_panelist">초청 패널</option>
                    <option value="moderator">사회자</option>
                    <option value="audience">청중</option>
                  </select>
                  <input
                    type="text"
                    value={participant.perspective.lens}
                    onChange={(e) => handleUpdateLens(idx, e.target.value)}
                    placeholder="관점(lens)"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveParticipant(idx)}
                    className="cursor-pointer rounded-lg border border-slate-800 px-2 py-1 text-xs text-slate-400 hover:border-rose-500/50 hover:text-rose-300"
                  >
                    삭제
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={handleAddParticipant}
                className="cursor-pointer rounded-lg border border-dashed border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-amber-400/60 hover:text-amber-300"
              >
                + 패널 추가
              </button>
            </div>
          ) : null}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-300 hover:text-white"
          >
            취소
          </button>
          <button
            type="button"
            disabled={!canSubmit}
            onClick={handleSubmit}
            className="cursor-pointer rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
          >
            포럼 개시
          </button>
        </div>
      </div>
    </div>
  );
}
