import { useEffect, useRef, useState } from "react";
import type { ActorSelection, Participant, StageCommand } from "../protocol/forum";
import { ACTION_LABELS, ROLE_LABELS, shortName } from "../protocol/labels";

interface CharacterPopoverProps {
  selection: ActorSelection;
  /** 반론할 수 있는 상대. 첫 번째가 기본값이다. */
  opponents: readonly Participant[];
  disabled: boolean;
  onCommand: (command: StageCommand) => void;
  onClose: () => void;
}

export function CharacterPopover(props: CharacterPopoverProps) {
  const { selection, opponents, disabled, onCommand, onClose } = props;
  const { participant, actionState, innerThought, side } = selection;
  const { perspective } = participant;
  const [opponentId, setOpponentId] = useState(opponents[0]?.id ?? "");
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => opener?.focus?.();
  }, []);

  const send = (command: StageCommand) => {
    onCommand(command);
    onClose();
  };

  return (
    <aside
      ref={ref}
      tabIndex={-1}
      aria-label={`${participant.name} 정보`}
      onKeyDown={(event) => event.key === "Escape" && onClose()}
      className={`animate-rise fixed inset-x-3 bottom-3 z-40 flex flex-col gap-3 rounded-2xl border border-slate-700 bg-slate-950/95 p-4 text-slate-100 shadow-2xl outline-none lg:absolute lg:inset-x-auto lg:top-3 lg:bottom-auto lg:w-72 ${side === "left" ? "lg:left-3" : "lg:right-3"}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">{participant.name}</h3>
          <p className="hint">
            {ROLE_LABELS[participant.role]} · {ACTION_LABELS[actionState]}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="닫기" className="btn btn-icon">
          ✕
        </button>
      </div>
      <p className="text-xs leading-relaxed text-slate-200">
        {[perspective.domain, perspective.lens, perspective.stance].filter(Boolean).join(" · ")}
      </p>
      {innerThought ? (
        <p className="rounded-xl bg-slate-900 p-2.5 text-xs leading-relaxed text-slate-200">
          <span className="font-medium text-amber-300">속마음</span> {innerThought}
        </p>
      ) : null}
      <button
        type="button"
        disabled={disabled}
        onClick={() => send({ kind: "give_floor", actorId: participant.id })}
        className="btn btn-primary"
      >
        발언권 주기
      </button>
      {opponents.length > 0 ? (
        <div className="flex gap-2">
          <select
            aria-label="반론할 상대"
            value={opponentId}
            onChange={(event) => setOpponentId(event.target.value)}
            className="field flex-1"
          >
            {opponents.map((opponent) => (
              <option key={opponent.id} value={opponent.id}>
                {shortName(opponent.name)}에게
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={disabled}
            onClick={() => send({ kind: "rebut", actorId: participant.id, opponentId })}
            className="btn btn-accent"
          >
            반론시키기
          </button>
        </div>
      ) : null}
    </aside>
  );
}
