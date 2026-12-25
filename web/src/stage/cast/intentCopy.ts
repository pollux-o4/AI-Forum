// 끌어 놓기의 결과를 알리는 문구(TWIN-002). 놓기 전 안내와 놓은 뒤 알림이 한 표를 쓴다.
import type { DropIntent } from "./blocking";

type Copy = readonly [before: string, after: string];

const COPY: Record<DropIntent["kind"], (rival: string) => Copy> = {
  give_floor: () => ["놓으면 발언권 부여", "발언권을 부여했어요."],
  rebut: (rival) => [`놓으면 ${rival}에게 반론`, `${rival}에게 반론을 요청했어요.`],
  go_home: () => ["놓으면 원래 자리로 이동", "원래 자리로 이동했어요."],
  stand: () => ["놓으면 여기로 이동", "자리를 이동했어요."],
};

export function describeIntent(
  intent: DropIntent,
  nameOf: (id: string) => string,
  done = false,
): string {
  const rival = intent.kind === "rebut" ? nameOf(intent.opponentId) : "";
  return COPY[intent.kind](rival)[done ? 1 : 0];
}
