import { useState } from "react";
import { Dialog } from "../hud/Dialog";
import type { Account } from "../protocol/account";
import { SUPPORT_EMAIL } from "../screens";

interface DeleteAccountDialogProps {
  account: Account;
  busy: boolean;
  onDelete: () => void;
  /** 구독을 해지할 결제사 화면을 연다. */
  onManage: () => void;
  onClose: () => void;
}

const LOSSES = ["모든 포럼과 토론 결과", "모든 방과 AI 연결", "빠른 분석 결과", "복구 코드"];

/** 계정 전체를 잃는 일이라, 잃는 것을 모두 보이고 확인 표시를 받은 뒤에 지운다. */
export function DeleteAccountDialog({
  account,
  busy,
  onDelete,
  onManage,
  onClose,
}: DeleteAccountDialogProps) {
  const [sure, setSure] = useState(false);
  const subscribed = account.allowance.plan.id !== "free";
  return (
    <Dialog
      title="계정 삭제"
      onClose={onClose}
      actions={
        <>
          <button type="button" onClick={onClose} className="btn max-sm:flex-1">
            취소
          </button>
          {subscribed ? (
            <button
              type="button"
              disabled={busy}
              onClick={onManage}
              className="btn btn-primary max-sm:flex-1"
            >
              구독 관리
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || !sure}
              onClick={onDelete}
              className="btn btn-danger max-sm:flex-1"
            >
              {busy ? "삭제 중" : "계정 삭제"}
            </button>
          )}
        </>
      }
    >
      {subscribed ? (
        <p className="text-[0.9375rem] leading-relaxed text-muted">
          현재 {account.allowance.plan.name} 이용권을 구독 중이에요. 결제가 계속되지 않도록 먼저
          구독을 해지해 주세요.
        </p>
      ) : (
        <div className="flex flex-col gap-4 text-[0.9375rem] leading-relaxed text-muted">
          <p>
            {account.email ? (
              <b className="wrap-anywhere block pb-1 text-base font-semibold text-label">
                {account.email}
              </b>
            ) : null}
            아래 내용이 즉시 삭제되며 복구할 수 없어요.
          </p>
          <ul className="flex list-disc flex-col gap-1 rounded-2xl bg-fill py-3 pr-4 pl-8">
            {LOSSES.map((loss) => (
              <li key={loss}>{loss}</li>
            ))}
            {account.email ? <li>이메일과 로그인 연결</li> : null}
          </ul>
          {account.kept ? (
            <p className="hint">
              로그인 인증 서비스에 남은 정보는{" "}
              <a href={`mailto:${SUPPORT_EMAIL}`} className="underline underline-offset-2">
                {SUPPORT_EMAIL}
              </a>
              로 삭제를 요청할 수 있어요.
            </p>
          ) : null}
          <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium text-label">
            <input
              type="checkbox"
              checked={sure}
              onChange={(event) => setSure(event.target.checked)}
              className="size-5 shrink-0 accent-accent"
            />
            복구할 수 없음을 확인했어요
          </label>
        </div>
      )}
    </Dialog>
  );
}
