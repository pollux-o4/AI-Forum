// 서버의 domain.Plans를 본뜬 계정. 화면을 보는 데 필요한 만큼만 둔다.
import type { Account, Plan, PlanId } from "../src/protocol/account";

const plan = (
  id: PlanId,
  name: string,
  credits: number,
  engine: Plan["engine"],
  experts: number,
  price_krw: number,
): Plan => ({ id, name, credits, engine, experts, price_krw });

const plans = [
  plan("free", "무료", 10, "light", 3, 0),
  plan("lite", "Lite", 60, "light", 4, 9900),
  plan("pro", "Pro", 200, "standard", 5, 29000),
];

export function fakeAccount({
  credits,
  used = 0,
  canBuy = false,
  on = "free",
  signIn = [],
  pc = null,
  ais = [],
}: {
  credits?: number;
  used?: number;
  canBuy?: boolean;
  on?: PlanId;
  signIn?: Account["sign_in"];
  pc?: Account["pc"];
  ais?: Account["ais"];
}): Account {
  const current = plans.find((item) => item.id === on) ?? plans[0];
  const left = (credits ?? current.credits) - used;
  return {
    allowance: {
      plan: current,
      used: current.credits - left,
      left,
      resets_at: "2027-01-15T00:00:00Z",
    },
    plans,
    can_buy: canBuy,
    hosted: credits !== undefined || pc !== null,
    costs: { quick: 1, forum: 5 },
    kept: false,
    email: "",
    sign_in: signIn,
    pc,
    ais,
  };
}
