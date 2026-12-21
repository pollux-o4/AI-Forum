import { useEffect, useState } from "react";
import {
  type ForumPreset,
  type Participant,
  type ParticipantRole,
  VENUE_CATALOG,
  type VenueTheme,
  validateLineupDiversity,
} from "../protocol/forum";

interface SessionCreatorModalProps {
  open: boolean;
  presets: readonly ForumPreset[];
  venuePreviews: Readonly<Record<VenueTheme, string>>;
  initialTopic?: string;
  onClose: () => void;
  onCreate: (input: {
    topic: string;
    presetId?: string;
    venueTheme: VenueTheme;
    participants: Participant[];
  }) => void;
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
  venuePreviews,
  initialTopic = "",
  onClose,
  onCreate,
}: SessionCreatorModalProps) {
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(presets[0]?.id ?? null);
  const [topic, setTopic] = useState(initialTopic || presets[0]?.topic || "");
  const [venueTheme, setVenueTheme] = useState<VenueTheme>(presets[0]?.venue_theme ?? "hd2d_hall");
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
  const activeVenue = VENUE_CATALOG.find((item) => item.id === venueTheme) ?? VENUE_CATALOG[0];

  const handleSelectPreset = (preset: ForumPreset) => {
    setSelectedPresetId(preset.id);
    setTopic(preset.topic);
    if (preset.venue_theme) {
      setVenueTheme(preset.venue_theme);
    }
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
      venueTheme,
      participants,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="새 포럼 개설"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-sm sm:p-4"
    >
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-950 p-4 text-slate-100 shadow-2xl sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white">새 포럼 개설</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              순수 코드로 렌더링되는 3종 HD-2D 무대 중 원하는 장소를 고르고 포럼을 시작하세요.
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

        {/* Visual 3-Venue HD-2D Gallery Selector */}
        <section className="mt-4" aria-label="포럼 장소 선택">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-200">포럼 장소(무대) 선택</span>
            <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-slate-300">
              {activeVenue.badge} · 실시간 코드 렌더
            </span>
          </div>

          {/* Large 16:9 Selected Venue Hero Preview */}
          <div className="relative mt-2 aspect-video w-full overflow-hidden rounded-xl border border-slate-700 bg-[#090b16]">
            {venuePreviews[activeVenue.id] ? (
              <img
                src={venuePreviews[activeVenue.id]}
                alt={`${activeVenue.name} 미리보기`}
                className="h-full w-full object-cover"
                style={{ imageRendering: "pixelated" }}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-500">
                무대 미리보기 생성 중...
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/95 via-slate-950/70 to-transparent px-3 pb-2.5 pt-8 sm:px-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-white">{activeVenue.name}</span>
                {activeVenue.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-white/15 bg-slate-950/70 px-2 py-0.5 text-[10px] text-slate-200"
                  >
                    {tag}
                  </span>
                ))}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-300">{activeVenue.subtitle}</p>
            </div>
          </div>

          {/* 3-Column Clickable Thumbnail Cards */}
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {VENUE_CATALOG.map((venue) => {
              const selected = venue.id === venueTheme;
              return (
                <button
                  key={venue.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setVenueTheme(venue.id)}
                  className={`group cursor-pointer overflow-hidden rounded-xl border text-left transition-all ${
                    selected
                      ? "border-amber-400 bg-amber-400/10 ring-1 ring-amber-400/50"
                      : "border-slate-800 bg-slate-900/70 hover:border-slate-600"
                  }`}
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-[#090b16]">
                    {venuePreviews[venue.id] ? (
                      <img
                        src={venuePreviews[venue.id]}
                        alt={venue.name}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                        style={{ imageRendering: "pixelated" }}
                      />
                    ) : null}
                    {selected ? (
                      <span className="absolute right-1.5 top-1.5 rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                        선택됨
                      </span>
                    ) : null}
                  </div>
                  <div className="px-2.5 py-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-[11px] font-semibold text-white">
                        {venue.name}
                      </span>
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: venue.accent }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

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
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {presets.map((preset) => {
                const isSelected = selectedPresetId === preset.id;
                const matchedVenue = VENUE_CATALOG.find((v) => v.id === preset.venue_theme);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className={`cursor-pointer rounded-xl border p-2.5 text-left transition-colors ${
                      isSelected
                        ? "border-amber-400 bg-amber-400/10"
                        : "border-slate-800 bg-slate-900/70 hover:border-slate-600"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-xs font-semibold text-white">
                        {preset.title}
                      </span>
                    </div>
                    {matchedVenue ? (
                      <div className="mt-1 flex items-center gap-1 text-[10px] text-slate-400">
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: matchedVenue.accent }}
                        />
                        <span>추천: {matchedVenue.name}</span>
                      </div>
                    ) : null}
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
