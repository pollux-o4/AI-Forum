import type { ReactNode } from "react";
import type { Point } from "../protocol/board";
import { pointLabel } from "../protocol/labels";
import { EvidenceList } from "../ui/EvidenceList";
import { Icon } from "../ui/Icon";

const TONES = { open: "text-muted", contested: "text-alert", settled: "text-good" } as const;

interface PointRowProps {
  point: Point;
  nameOf: (id: string) => string;
  /** 지금 이 쟁점을 말하는 중이다. */
  current?: boolean;
  /** 더는 논의하지 않는다. */
  ended?: boolean;
  /** 묶음의 제목이 이미 상태를 말한다. */
  hideStatus?: boolean;
  /** 이 쟁점에서 할 수 있는 일. */
  children?: ReactNode;
}

/** 쟁점 하나: 무엇이, 어디까지 왔고, 마지막에 누가 뭐라고 했는지. */
export function PointRow({ point, nameOf, current, ended, hideStatus, children }: PointRowProps) {
  const { status, stand, stand_by: by, against, raised_by: from } = point;
  const settled = status === "settled";
  const live = current && !settled;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {against && from ? (
        <p className="text-[0.8125rem] font-semibold text-muted">
          {nameOf(from)}의 반론 ({nameOf(against)} 의견)
        </p>
      ) : null}
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-[0.9375rem] leading-relaxed font-semibold break-words text-label">
          {point.title}
        </p>
        {hideStatus ? null : (
          <span
            className={`flex shrink-0 items-center gap-1 text-[0.8125rem] leading-6 font-semibold ${live ? "text-accent" : TONES[status]}`}
          >
            {settled ? <Icon name="check" size={14} /> : null}
            {live ? "지금 논의 중" : ended && !settled ? "남은 쟁점" : pointLabel(point)}
          </span>
        )}
      </div>
      {stand ? (
        <p className="text-[0.9375rem] leading-relaxed break-words text-muted">
          {by ? <span className="font-medium text-label">{nameOf(by)} </span> : null}
          {stand}
        </p>
      ) : null}
      <EvidenceList items={point.evidence} />
      {children}
    </div>
  );
}
