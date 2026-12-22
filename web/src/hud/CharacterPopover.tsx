import { useEffect, useRef, useState } from "react";
import type { ActorSelection, Participant, StageCommand } from "../protocol/forum";
import { ACTION_LABELS, ROLE_LABELS, shortName } from "../protocol/labels";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";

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
      className={`material animate-rise fixed inset-x-3 bottom-3 z-40 flex flex-col gap-4 rounded-[1.75rem] p-5 text-label outline-none lg:absolute lg:inset-x-auto lg:top-14 lg:bottom-auto lg:w-80 ${side === "left" ? "lg:left-3" : "lg:right-3"}`}
    >
      <div className="flex items-center gap-3">
        <Avatar name={participant.name} />
        <div className="min-w-0 flex-1">
          <h3 className="title">{participant.name}</h3>
          <p className="text-[0.8125rem] text-muted">
            {ROLE_LABELS[participant.role]} · {ACTION_LABELS[actionState]}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="닫기" className="btn btn-icon">
          <Icon name="close" />
        </button>
      </div>
      <p className="text-sm leading-relaxed text-muted">
        {[perspective.domain, perspective.lens, perspective.stance].filter(Boolean).join(" · ")}
      </p>
      {innerThought ? (
        <p className="rounded-2xl bg-fill p-3.5 text-[0.9375rem] leading-relaxed">
          <span className="mb-0.5 block text-[0.8125rem] font-medium text-accent">속마음</span>
          {innerThought}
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
          <Select
            label="반론할 상대"
            options={opponents.map(({ id, name }) => ({ id, label: `${shortName(name)}에게` }))}
            value={opponentId}
            onChange={setOpponentId}
            className="flex-1"
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => send({ kind: "rebut", actorId: participant.id, opponentId })}
            className="btn btn-tint"
          >
            반론시키기
          </button>
        </div>
      ) : null}
    </aside>
  );
}
