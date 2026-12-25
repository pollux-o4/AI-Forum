import type { ReactNode } from "react";
import type { Decision } from "../protocol/forum";
import { DecisionView } from "./DecisionView";
import { Dialog } from "./Dialog";

/** 비교 결과 하나. 방금 만든 것과 지난 것을 같은 창으로 본다. */
export function DecisionDialog({
  decision,
  actions,
  onClose,
}: {
  decision: Decision;
  actions?: ReactNode;
  onClose: () => void;
}) {
  return (
    <Dialog title={decision.topic} eyebrow="분석 결과" onClose={onClose} actions={actions}>
      <DecisionView decision={decision} />
    </Dialog>
  );
}
