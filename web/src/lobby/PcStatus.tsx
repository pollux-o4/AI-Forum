import { useState } from "react";
import { later } from "../later";
import type { PcAi } from "../protocol/account";

const PcFix = later(() => import("./dialogs").then((m) => m.PcFix));

interface PcStatusProps {
  pc: readonly PcAi[];
  busy: boolean;
  /** 고친 뒤 다시 물어본다. */
  onCheck: () => void;
}

function readyLine(names: readonly string[]): string {
  if (names.length > 1) return `${names.join(", ")} 준비됨`;
  if (names.length === 1) return `${names[0]} 준비됨 · 두 관점으로 답해요`;
  return "지금 답할 수 있는 AI가 없어요";
}

/** 시작하기 전에 누가 답할지 알린다. 문제가 있으면 고치는 길까지 이 자리에 둔다. */
export function PcStatus({ pc, busy, onCheck }: PcStatusProps) {
  const [fixing, setFixing] = useState(false);
  if (pc.length === 0) {
    return <span>이 PC에 Claude Code나 Codex를 설치하고 로그인해 주세요.</span>;
  }
  const checking = pc.some((ai) => ai.checking);
  const ready = pc.filter((ai) => ai.ready);
  const stuck = pc.filter((ai) => ai.problem);
  return (
    <>
      <span role="status" className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className={`h-2 w-2 shrink-0 rounded-full ${checking ? "animate-breathe bg-accent" : ready.length > 0 ? "bg-good" : "bg-alert"}`}
        />
        {checking ? "AI 확인 중" : readyLine(ready.map(({ name }) => name))}
      </span>
      {stuck.length > 0 && !checking ? (
        <button
          type="button"
          aria-expanded={fixing}
          onPointerEnter={PcFix.preload}
          onClick={() => setFixing(!fixing)}
          className="btn btn-plain text-label"
        >
          {stuck.map(({ name }) => name).join(", ")} 연결하기
        </button>
      ) : null}
      {fixing && stuck.length > 0 ? <PcFix stuck={stuck} busy={busy} onCheck={onCheck} /> : null}
    </>
  );
}
