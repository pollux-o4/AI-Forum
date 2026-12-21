import { AnimatePresence, motion } from "motion/react";
import type { StageCharacterSelection } from "../protocol/forum";

interface CharacterPopoverProps {
  selection: StageCharacterSelection | null;
  onSelectSpeaker: (participantId: string) => void;
  onDirectRebuttal: (participantId: string) => void;
  onClose: () => void;
}

const ROLE_LABELS: Record<string, string> = {
  keynote_speaker: "기조연설자",
  presenter: "발표자",
  guest_panelist: "초청 패널",
  moderator: "사회자",
  audience: "청중",
};

const ACTION_LABELS: Record<string, string> = {
  speaking: "발언 중",
  listening: "경청 중",
  noting: "메모 중",
  raising_hand: "발언 요청",
  applauding: "공감·박수",
  thinking: "숙고 중",
  rebuttal_ready: "반론 준비",
};

export function CharacterPopover({
  selection,
  onSelectSpeaker,
  onDirectRebuttal,
  onClose,
}: CharacterPopoverProps) {
  return (
    <AnimatePresence>
      {selection ? (
        <motion.aside
          key={selection.participant.id}
          initial={{ opacity: 0, y: 10, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.97 }}
          transition={{ duration: 0.18 }}
          aria-label="캐릭터 정보 팝오버"
          className="fixed right-4 bottom-24 z-40 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-700 bg-slate-950/95 p-4 text-slate-100 shadow-2xl backdrop-blur"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="text-sm font-semibold text-white">{selection.participant.name}</h3>
                <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                  {ROLE_LABELS[selection.participant.role] ?? selection.participant.role}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                {ACTION_LABELS[selection.actionState] ?? selection.actionState}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="cursor-pointer rounded-lg border border-slate-800 px-2 py-0.5 text-xs text-slate-400 transition-colors hover:border-slate-600 hover:text-white"
            >
              ✕
            </button>
          </div>

          <div className="mt-3 space-y-2 rounded-xl border border-slate-800 bg-slate-900/70 p-2.5 text-xs">
            <div className="flex justify-between gap-3">
              <span className="shrink-0 whitespace-nowrap text-slate-400">영역</span>
              <span className="text-right font-medium text-slate-200">
                {selection.participant.perspective.domain}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="shrink-0 whitespace-nowrap text-slate-400">시각</span>
              <span className="text-right font-medium text-slate-200">
                {selection.participant.perspective.lens}
              </span>
            </div>
            {selection.participant.perspective.stance ? (
              <div className="flex justify-between gap-3">
                <span className="shrink-0 whitespace-nowrap text-slate-400">입장</span>
                <span className="text-right text-slate-300">
                  {selection.participant.perspective.stance}
                </span>
              </div>
            ) : null}
            <div className="pt-1">
              <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                <span>도발도</span>
                <span className="font-mono text-amber-300">
                  {selection.participant.perspective.provocation_level}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-amber-400"
                  style={{
                    width: `${Math.max(0, Math.min(100, selection.participant.perspective.provocation_level))}%`,
                  }}
                />
              </div>
            </div>
          </div>

          {selection.innerThought ? (
            <div className="mt-3 rounded-xl border border-slate-800 bg-slate-900/50 p-2.5">
              <div className="text-[10px] font-medium text-amber-300">속마음 (Inner Thought)</div>
              <p className="mt-1 text-xs leading-relaxed text-slate-200">
                “{selection.innerThought}”
              </p>
            </div>
          ) : null}

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => onSelectSpeaker(selection.participant.id)}
              className="flex-1 cursor-pointer rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-300"
            >
              발언 지목
            </button>
            <button
              type="button"
              onClick={() => onDirectRebuttal(selection.participant.id)}
              className="flex-1 cursor-pointer rounded-xl border border-amber-400/50 bg-amber-400/10 px-3 py-1.5 text-xs font-medium text-amber-300 transition-colors hover:bg-amber-400/20"
            >
              반론 지시
            </button>
          </div>
        </motion.aside>
      ) : null}
    </AnimatePresence>
  );
}
