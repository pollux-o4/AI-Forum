import type { InterventionKind, StageCommand } from "./protocol/forum";

/**
 * TWIN-002: Maps a stage drag/drop command into the server intervention payload.
 */
export function toIntervention(command: StageCommand): {
  kind: InterventionKind;
  target_id: string;
  payload?: Record<string, unknown>;
} {
  switch (command.kind) {
    case "give_floor":
      return {
        kind: "select_speaker",
        target_id: command.actorId,
      };
    case "rebut":
      return {
        kind: "direct_rebuttal",
        target_id: command.actorId,
        payload: { opponent_id: command.opponentId },
      };
  }
}

const ERROR_NOTICES: readonly (readonly [RegExp, string])[] = [
  [/[가-힣]/, ""],
  [/websocket/i, "실시간 연결이 잠시 불안정합니다. 자동으로 다시 연결합니다."],
  [/not found|404/i, "요청한 포럼이나 항목을 찾을 수 없습니다."],
  [/fetch|network/i, "서버에 연결할 수 없습니다. 네트워크 상태를 확인해 주세요."],
  [/completed/i, "이미 끝난 포럼입니다."],
  [/invalid|required|400/i, "입력 내용을 다시 확인해 주세요."],
];

/** 서버 오류를 사용자가 이해할 수 있는 한국어 안내로 바꾼다. */
export function formatKoreanError(err: unknown): string {
  const raw = (err instanceof Error ? err.message : String(err ?? "")).trim();
  const match = ERROR_NOTICES.find(([pattern]) => pattern.test(raw));
  if (!match) return "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";
  return match[1] || raw;
}
