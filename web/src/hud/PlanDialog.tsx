import { type Account, describeCredits, type Plan, renewalDay } from "../protocol/account";
import { CopyField } from "../ui/CopyField";
import { Dialog } from "./Dialog";

interface PlanDialogProps {
  account: Account;
  /** 이용량이 모자라 하려던 일을 못 했을 때 열렸다. */
  blocked: boolean;
  mcpUrl: string;
  busy: boolean;
  onClose: () => void;
  onBuy: (plan: Plan["id"]) => void;
  onManage: () => void;
  /** 로그인과 계정 열쇠가 있는 화면. */
  accountHref: string;
}

const won = new Intl.NumberFormat("ko-KR");
const MODELS: Record<Plan["engine"], string> = {
  light: "빠른 모델",
  standard: "균형 잡힌 모델",
};

function Meter({ account, blocked }: Pick<PlanDialogProps, "account" | "blocked">) {
  const { allowance, costs } = account;
  const { credits } = allowance.plan;
  return (
    <section className="rounded-3xl bg-fill p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="title">이번 달 잔여 이용량</h3>
        <span className="text-lg font-bold tabular-nums">
          {allowance.left}
          <span className="text-sm font-medium text-faint"> / {credits}</span>
        </span>
      </div>
      <div aria-hidden="true" className="mt-3 h-2 overflow-hidden rounded-full bg-fill-strong">
        <div
          className="h-full rounded-full bg-accent"
          style={{ width: `${Math.min(100, (allowance.left / credits) * 100)}%` }}
        />
      </div>
      {blocked ? (
        <ul className="mt-4 flex flex-col gap-1.5 text-[0.9375rem] leading-relaxed text-muted">
          <li>
            <b className="font-semibold text-label">일시 중단</b> 새 AI 분석과 AI 포럼 시작
          </li>
          <li>
            <b className="font-semibold text-label">계속 이용 가능</b> 진행 중인 포럼, 지난 결과,
            예시 포럼, 내 AI 연결
          </li>
          <li>
            <b className="font-semibold text-label">충전일</b> {renewalDay(account)}
          </li>
        </ul>
      ) : (
        <p className="hint mt-3">
          {describeCredits(allowance.left, costs)}을 이용할 수 있어요. {renewalDay(account)}에
          충전돼요.
        </p>
      )}
    </section>
  );
}

function PlanCard({ plan, account, busy, onBuy }: { plan: Plan } & PlanDialogProps) {
  const current = plan.id === account.allowance.plan.id;
  const subscribed = account.allowance.plan.id !== "free";
  return (
    <li
      className={`flex flex-col gap-3 rounded-3xl p-5 ${current ? "bg-accent/10" : "bg-fill"}`}
      aria-current={current || undefined}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="title">{plan.name}</h4>
        <span className="text-sm text-muted tabular-nums">월 {won.format(plan.price_krw)}원</span>
      </div>
      <ul className="flex flex-1 flex-col gap-1 text-sm leading-relaxed text-muted">
        <li>한 달에 {describeCredits(plan.credits, account.costs)}</li>
        <li>빠른 분석에 전문가 {plan.experts}명</li>
        <li>{MODELS[plan.engine]}</li>
      </ul>
      {current ? (
        <p className="py-2 text-sm font-semibold text-accent">현재 이용권</p>
      ) : account.can_buy && !subscribed ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => onBuy(plan.id)}
          className="btn btn-tint"
          aria-label={`${plan.name} 구독`}
        >
          구독
        </button>
      ) : null}
    </li>
  );
}

/** 이용량과 이용권. 막혔을 때도 돈 들지 않는 길을 함께 보여 준다. */
export function PlanDialog(props: PlanDialogProps) {
  const { account, blocked, onManage } = props;
  const paid = account.allowance.plan.id !== "free";
  return (
    <Dialog
      title={blocked ? "이번 달 이용량이 부족해요" : "이용량과 이용권"}
      onClose={props.onClose}
    >
      <div className="flex flex-col gap-3">
        {account.hosted ? (
          <Meter account={account} blocked={blocked} />
        ) : (
          <p className="rounded-3xl bg-fill p-5 text-[0.9375rem] leading-relaxed text-muted">
            이 서버에는 아직 AI가 연결되지 않았어요. 예시 포럼을 보거나 내 AI를 연결해 이용할 수
            있어요.
          </p>
        )}
        <section className="rounded-3xl bg-fill p-5">
          <h3 className="title">내 AI로 무료 이용</h3>
          <p className="mt-1 mb-3 text-[0.9375rem] leading-relaxed text-muted">
            MCP 주소 연결을 지원하는 AI 앱에 아래 주소를 추가하고 “전문가 의견을 비교해 줘”라고
            요청하세요. 이용량은 차감되지 않아요.
          </p>
          <CopyField label="MCP 주소" value={props.mcpUrl} />
        </section>
        <section aria-label="이용권" hidden={!account.hosted}>
          <ul className="grid gap-3 sm:grid-cols-2">
            {account.plans.map((plan) => (
              <PlanCard key={plan.id} {...props} plan={plan} />
            ))}
          </ul>
          {account.can_buy ? null : (
            <p className="hint mt-3 px-1">
              유료 이용권은 준비 중이에요. 금액과 이용량은 변경될 수 있어요.
            </p>
          )}
          {paid && account.can_buy ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1">
              <p className="hint">이용권을 변경하려면 현재 구독을 해지한 뒤 다시 선택하세요.</p>
              <button type="button" onClick={onManage} className="btn">
                결제 수단·해지 관리
              </button>
            </div>
          ) : null}
        </section>
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-fill p-5">
          <h3 className="title">다른 기기에서 이용</h3>
          <a href={props.accountHref} className="btn">
            {account.kept ? "내 계정" : account.sign_in.length > 0 ? "로그인" : "복구 코드"}
          </a>
        </section>
      </div>
    </Dialog>
  );
}
