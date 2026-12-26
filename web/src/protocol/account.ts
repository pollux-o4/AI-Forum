// 계정·이용량 계약 (DATA-003). 이용권의 값은 서버의 domain.Plans만 정한다.
import type { Companion } from "./companion";
import type { Decision } from "./decision";

export type PlanId = "free" | "lite" | "pro";

export interface Plan {
  id: PlanId;
  name: string;
  credits: number;
  engine: "light" | "standard";
  experts: number;
  price_krw: number;
}

/** 서버와 같은 PC에 있는 AI(FORUM-014). */
export interface PcAi {
  id: string;
  name: string;
  ready: boolean;
  /** 답할 수 없는 이유. */
  problem?: string;
  /** 로그인이 문제일 때 PC에서 실행할 명령. */
  login?: string;
  /** 답할 수 있는지 알아보는 중이다. */
  checking?: boolean;
}

export interface Account {
  allowance: { plan: Plan; used: number; left: number; resets_at: string };
  plans: Plan[];
  /** 결제가 열려 있다. */
  can_buy: boolean;
  /** 서비스가 제공하는 AI가 연결되어 있다. */
  hosted: boolean;
  costs: { quick: number; forum: number };
  /** 로그인해 두어 다른 기기에서도 열 수 있다. */
  kept: boolean;
  email: string;
  /** 쓸 수 있는 로그인 방법. 설정되지 않은 서버에서는 비어 있다. */
  sign_in: SignInMethod[];
  /** 내 PC의 AI. 개인용 서버가 아니면 null이다. 내 AI가 답하므로 이용량을 쓰지 않는다. */
  pc: PcAi[] | null;
  /** 한 번 연결해 둔 내 AI. */
  ais: Companion[];
  /** 클라우드에서 도는 AI에게 알려 줄 주소. 열어 두지 않았으면 없다. */
  ai_origin?: string;
}

export type SignInMethod = "kakao" | "google";

export interface Analysis {
  id: string;
  decision: Decision;
  created_at: string;
}

export interface Invite {
  code: string;
  expires_at: string;
}

export interface Guest {
  participant_id: string;
  guest_name: string;
}

/** 이용량을 쓰는 단추 곁에 적는 말(FORUM-006). */
export const describeCost = (cost: number, left: number): string =>
  `이용량 ${cost} 사용 · 남은 이용량 ${left}`;

/** 남은 양을 할 수 있는 일로 풀어 쓴다. 토큰이나 점수보다 쉽게 가늠된다. */
export function describeCredits(credits: number, costs: Account["costs"]): string {
  const quick = Math.floor(credits / costs.quick);
  const forums = Math.floor(credits / costs.forum);
  return forums > 0 ? `빠른 분석 ${quick}번 또는 포럼 ${forums}번` : `빠른 분석 ${quick}번`;
}

export function renewalDay(account: Account): string {
  return new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric" }).format(
    new Date(account.allowance.resets_at),
  );
}
