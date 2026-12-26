// 현재판 쟁점(Point)과 후속 포럼 이월(Carried) 계약 (DATA-005).
export const POINT_STATUSES = ["open", "contested", "settled"] as const;
export type PointStatus = (typeof POINT_STATUSES)[number];

export interface Point {
  id: string;
  title: string;
  why?: string;
  raised_by?: string;
  against?: string;
  status: PointStatus;
  stand?: string;
  stand_by?: string;
  evidence?: string[];
  moves?: number;
  seq: number;
}

export interface Carried {
  session_id: string;
  topic: string;
  chosen?: string;
  outcome?: string;
  points: Point[];
}

/** 쟁점이 어디까지 왔는지. */
export function pointLabel({ status, moves = 0 }: Point): string {
  if (status === "settled") return "정리됨";
  if (status === "contested") return "의견 갈림";
  return moves > 0 ? "논의 중" : "논의 전";
}
