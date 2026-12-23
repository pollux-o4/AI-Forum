import { useState } from "react";
import { Dialog } from "../hud/Dialog";
import { KeepAccount } from "../hud/KeepAccount";
import type { SignInMethod } from "../protocol/account";

/** 조용한 한 줄. 누른 사람에게만 로그인 단추를 보여 준다. */
export function KeepLine({ methods, back }: { methods: readonly SignInMethod[]; back: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-fill py-1 pr-1 pl-4 text-[0.8125rem] text-muted">
      이 방은 이 기기에만 있습니다.
      <button type="button" onClick={() => setOpen(true)} className="btn btn-plain text-label">
        보관하기
      </button>
      {open ? (
        <Dialog title="방 보관하기" onClose={() => setOpen(false)}>
          <p className="mb-4 text-[0.9375rem] leading-relaxed text-muted">
            로그인하면 다른 기기에서도 이 방을 열 수 있습니다. 로그인하지 않아도 이 기기에서는 계속
            쓸 수 있습니다.
          </p>
          <KeepAccount methods={methods} back={back} />
        </Dialog>
      ) : null}
    </div>
  );
}
