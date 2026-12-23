import { type FormEvent, useState } from "react";
import { type Account, describeCredits, type Plan, renewalDay } from "../protocol/account";
import { CopyField } from "../ui/CopyField";
import { Dialog } from "./Dialog";
import { KeepAccount } from "./KeepAccount";

interface PlanDialogProps {
  account: Account;
  /** 이용량이 모자라 하려던 일을 못 했을 때 열렸다. */
  blocked: boolean;
  mcpUrl: string;
  busy: boolean;
  onClose: () => void;
  onBuy: (plan: Plan["id"]) => void;
  onManage: () => void;
  onMakeKey: () => Promise<string | null>;
  onRestore: (key: string) => Promise<boolean>;
  onSignOut: () => void;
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
        <h3 className="title">이번 달 남은 이용량</h3>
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
            <b className="font-semibold text-label">잠시 멈추는 것</b> 새 AI 분석과 AI 포럼 시작
          </li>
          <li>
            <b className="font-semibold text-label">계속되는 것</b> 시작한 포럼, 지난 결과, 예시
            포럼, 내 AI로 쓰기
          </li>
          <li>
            <b className="font-semibold text-label">다시 차는 날</b> {renewalDay(account)}
          </li>
        </ul>
      ) : (
        <p className="hint mt-3">
          {describeCredits(allowance.left, costs)}을 할 수 있습니다. {renewalDay(account)}에 다시
          찹니다.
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
        <p className="py-2 text-sm font-semibold text-accent">지금 쓰는 이용권</p>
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

function AccountKey({
  busy,
  onMakeKey,
  onRestore,
}: Pick<PlanDialogProps, "busy" | "onMakeKey" | "onRestore">) {
  const [made, setMade] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const restore = async (event: FormEvent) => {
    event.preventDefault();
    if (typed.trim() && (await onRestore(typed.trim()))) setTyped("");
  };
  return (
    <details className="group rounded-3xl bg-fill p-5">
      <summary className="title cursor-pointer list-none">다른 기기에서 이어 쓰기</summary>
      <div className="mt-3 flex flex-col gap-4">
        {made ? (
          <>
            <CopyField label="계정 열쇠" value={made} />
            <p className="hint">
              이 열쇠가 있으면 누구나 이 계정을 쓸 수 있습니다. 다시 볼 수 없으니 안전한 곳에
              보관하세요.
            </p>
          </>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => void onMakeKey().then(setMade)}
            className="btn self-start"
          >
            계정 열쇠 만들기
          </button>
        )}
        <form onSubmit={restore} className="flex flex-col gap-2">
          <label htmlFor="account-key" className="text-sm font-medium">
            가진 열쇠로 계정 열기
          </label>
          <div className="flex gap-2">
            <input
              id="account-key"
              value={typed}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setTyped(event.target.value)}
              className="field flex-1"
            />
            <button type="submit" disabled={busy || !typed.trim()} className="btn">
              열기
            </button>
          </div>
          <p className="hint">이 기기는 그 계정으로 바뀌고, 지금 목록은 보이지 않게 됩니다.</p>
        </form>
      </div>
    </details>
  );
}

/** 다른 기기에서 이어 쓰는 길. 로그인을 쓸 수 있으면 그것 하나만 권하고, 없으면 열쇠를 쓴다. */
function Keep(props: PlanDialogProps) {
  const { account, busy, onSignOut } = props;
  if (account.sign_in.length === 0) return <AccountKey {...props} />;
  return (
    <section className="flex flex-col gap-3 rounded-3xl bg-fill p-5">
      <h3 className="title">다른 기기에서 이어 쓰기</h3>
      {account.kept ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[0.9375rem] text-muted">
            {account.email || "로그인한 계정"}으로 보관하고 있습니다.
          </p>
          <button type="button" disabled={busy} onClick={onSignOut} className="btn">
            이 기기에서 로그아웃
          </button>
        </div>
      ) : (
        <>
          <p className="text-[0.9375rem] leading-relaxed text-muted">
            로그인하면 지금 있는 포럼과 방이 그대로 보관됩니다. 이미 보관한 것이 있으면 함께
            열립니다.
          </p>
          <KeepAccount methods={account.sign_in} back={window.location.pathname} />
        </>
      )}
    </section>
  );
}

/** 이용량과 이용권. 막혔을 때도 돈 들지 않는 길을 함께 보여 준다. */
export function PlanDialog(props: PlanDialogProps) {
  const { account, blocked, onManage } = props;
  const paid = account.allowance.plan.id !== "free";
  return (
    <Dialog
      title={blocked ? "이번 달 이용량이 모자랍니다" : "이용량과 이용권"}
      onClose={props.onClose}
    >
      <div className="flex flex-col gap-3">
        {account.hosted ? (
          <Meter account={account} blocked={blocked} />
        ) : (
          <p className="rounded-3xl bg-fill p-5 text-[0.9375rem] leading-relaxed text-muted">
            이 서버에는 아직 AI가 연결되지 않았습니다. 예시 포럼을 보거나, 내 AI를 연결해 쓸 수
            있습니다.
          </p>
        )}
        <section className="rounded-3xl bg-fill p-5">
          <h3 className="title">내 AI로 무료로 쓰기</h3>
          <p className="mt-1 mb-3 text-[0.9375rem] leading-relaxed text-muted">
            주소로 MCP를 연결할 수 있는 AI 앱에 아래 주소를 추가하고 “전문가들을 불러 비교해 줘”라고
            말해 보세요. 이용량을 쓰지 않습니다.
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
              유료 이용권은 준비 중입니다. 금액과 이용량은 바뀔 수 있습니다.
            </p>
          )}
          {paid && account.can_buy ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1">
              <p className="hint">다른 이용권으로 바꾸려면 지금 구독을 해지한 뒤 다시 고르세요.</p>
              <button type="button" onClick={onManage} className="btn">
                결제 수단·해지 관리
              </button>
            </div>
          ) : null}
        </section>
        <Keep {...props} />
      </div>
    </Dialog>
  );
}
