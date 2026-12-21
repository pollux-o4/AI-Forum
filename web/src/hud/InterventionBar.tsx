import { useState } from "react";
import type { ControlMode, InterventionKind, SessionStatus } from "../protocol/forum";
import { ModeToggle } from "./ModeToggle";

interface InterventionBarProps {
  mode: ControlMode;
  status: SessionStatus;
  toneOffset: number;
  disabled?: boolean;
  onModeChange: (mode: ControlMode) => void;
  onStart: () => void;
  onPauseToggle: () => void;
  onNextTurn: () => void;
  onToneChange: (offset: number) => void;
  onIntervene: (kind: InterventionKind, payload?: { content?: string; target_id?: string }) => void;
}

export function InterventionBar({
  mode,
  status,
  toneOffset,
  disabled = false,
  onModeChange,
  onStart,
  onPauseToggle,
  onNextTurn,
  onToneChange,
  onIntervene,
}: InterventionBarProps) {
  const [issueDraft, setIssueDraft] = useState("");
  const [speechDraft, setSpeechDraft] = useState("");

  const handleInjectIssue = () => {
    const content = issueDraft.trim();
    if (!content) {
      return;
    }
    onIntervene("inject_issue", { content });
    setIssueDraft("");
  };

  const handleUserSpeech = () => {
    const content = speechDraft.trim();
    if (!content) {
      return;
    }
    onIntervene("user_speech", { content });
    setSpeechDraft("");
  };

  return (
    <section
      aria-label="사회자 자유 간섭 컨트롤"
      className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-950/90 p-3 text-slate-100 shadow-lg"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ModeToggle mode={mode} onModeChange={onModeChange} />

        <div className="flex flex-wrap items-center gap-1.5">
          {status === "draft" ? (
            <button
              type="button"
              disabled={disabled}
              onClick={onStart}
              className="cursor-pointer rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              포럼 시작
            </button>
          ) : (
            <button
              type="button"
              disabled={disabled}
              onClick={onPauseToggle}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-100 transition-colors hover:border-amber-400/60 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {status === "paused" ? "재개" : "일시정지"}
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={onNextTurn}
            className="cursor-pointer rounded-xl border border-amber-400/50 bg-amber-400/10 px-3 py-1.5 text-xs font-medium text-amber-300 transition-colors hover:bg-amber-400/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            다음 발언
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onIntervene("summon_guest")}
            className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-amber-400/60 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            초청 패널 소환
          </button>
        </div>
      </div>

      <div className="grid gap-2 md:grid-cols-2">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={issueDraft}
            onChange={(e) => setIssueDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                handleInjectIssue();
              }
            }}
            placeholder="새 쟁점 투하..."
            disabled={disabled}
            className="min-w-0 flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400/70 focus:outline-none"
          />
          <button
            type="button"
            disabled={disabled || !issueDraft.trim()}
            onClick={handleInjectIssue}
            className="shrink-0 cursor-pointer rounded-xl border border-amber-400/50 bg-amber-400/15 px-3 py-1.5 text-xs font-medium text-amber-300 transition-colors hover:bg-amber-400/25 disabled:cursor-not-allowed disabled:opacity-40"
          >
            쟁점 투하
          </button>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={speechDraft}
            onChange={(e) => setSpeechDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                handleUserSpeech();
              }
            }}
            placeholder="직접 발언 입력..."
            disabled={disabled}
            className="min-w-0 flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400/70 focus:outline-none"
          />
          <button
            type="button"
            disabled={disabled || !speechDraft.trim()}
            onClick={handleUserSpeech}
            className="shrink-0 cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 transition-colors hover:border-amber-400/60 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
          >
            직접 발언
          </button>
        </div>
      </div>

      <div className="flex items-center gap-3 border-t border-slate-800/80 pt-2">
        <span className="shrink-0 text-[11px] font-medium text-slate-400">논조 조절</span>
        <span className="text-[11px] text-slate-500">현실적</span>
        <input
          type="range"
          min={-50}
          max={50}
          value={toneOffset}
          disabled={disabled}
          onChange={(e) => onToneChange(Number(e.target.value))}
          onMouseUp={() => onIntervene("adjust_tone")}
          onTouchEnd={() => onIntervene("adjust_tone")}
          aria-label="논조 조절 슬라이더"
          className="h-1.5 flex-1 cursor-pointer accent-amber-400"
        />
        <span className="text-[11px] text-slate-500">도발적</span>
        <span className="w-9 shrink-0 text-right font-mono text-[11px] text-amber-300">
          {toneOffset > 0 ? `+${toneOffset}` : toneOffset}
        </span>
      </div>
    </section>
  );
}
