// 끌어 놓기의 결과를 알리는 문구(TWIN-002). 놓기 전 안내와 놓은 뒤 알림이 한 표를 쓴다.
import type { DropIntent } from "./blocking";

type Copy = readonly [before: string, after: string];

const COPY: Record<DropIntent["kind"], (rival: string) => Copy> = {
  give_floor: () => ["놓으면 발언권을 줍니다", "발언권을 주었습니다."],
  rebut: (rival) => [`놓으면 ${rival}에게 반론합니다`, `${rival}에게 반론을 요청했습니다.`],
  go_home: () => ["놓으면 제자리로 돌아갑니다", "원래 자리로 돌아갑니다."],
  stand: () => ["놓으면 여기에 섭니다", "자리를 옮겼습니다."],
};

export function describeIntent(
  intent: DropIntent,
  nameOf: (id: string) => string,
  done = false,
): string {
  const rival = intent.kind === "rebut" ? nameOf(intent.opponentId) : "";
  return COPY[intent.kind](rival)[done ? 1 : 0];
}
