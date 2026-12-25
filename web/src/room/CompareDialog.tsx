import { DecisionDetails } from "../hud/DecisionDetails";
import { Dialog } from "../hud/Dialog";
import type { Decision } from "../protocol/decision";

interface CompareDialogProps {
  decision: Decision;
  bestId: string;
  busy: boolean;
  onChoose: (optionId: string) => void;
  onClose: () => void;
}

/** 모든 안을 견주어 보고 그 자리에서 고른다. */
export function CompareDialog({ decision, bestId, busy, onChoose, onClose }: CompareDialogProps) {
  return (
    <Dialog title={decision.topic} eyebrow="안을 선택하면 바로 진행해요" onClose={onClose}>
      <ul aria-label="선택 가능한 안" className="mb-3 flex flex-col gap-2">
        {decision.options.map((option) => (
          <li key={option.id}>
            <button
              type="button"
              disabled={busy}
              onClick={() => onChoose(option.id)}
              className="choice flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2.5"
            >
              <span className="min-w-0">
                <b className="block font-semibold">{option.title}</b>
                <span className="block text-sm leading-relaxed text-muted">{option.summary}</span>
              </span>
              <span className="shrink-0 text-sm font-semibold text-accent">
                {option.id === bestId ? "추천" : ""}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <DecisionDetails decision={decision} />
    </Dialog>
  );
}
