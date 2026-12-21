type ForumStage = "keynote" | "presentation" | "panel" | "qa";

export type ControlMode = "auto_mode" | "manual_intervention";

export const FORUM_STAGES: readonly ForumStage[] = [
  "keynote",
  "presentation",
  "panel",
  "qa",
] as const;

export const STAGE_LABELS: Record<ForumStage, string> = {
  keynote: "개회 · 기조연설",
  presentation: "발표",
  panel: "패널 토의",
  qa: "청중 질의응답",
};
