import type { PcAi } from "../protocol/account";
import { CopyField } from "../ui/CopyField";

interface PcFixProps {
  /** 답할 수 없는 AI. */
  stuck: readonly PcAi[];
  busy: boolean;
  /** 고친 뒤 다시 물어본다. */
  onCheck: () => void;
}

/** 이유, 할 일, 확인을 한 자리에. 로그인은 사용자가 PC에서 직접 한다. */
export function PcFix({ stuck, busy, onCheck }: PcFixProps) {
  return (
    <div className="animate-rise card order-last flex w-full flex-col gap-4 text-left">
      {stuck.map((ai) => (
        <div key={ai.id} className="flex flex-col gap-2">
          <p className="text-[0.9375rem] text-label">{ai.problem}</p>
          {ai.login ? (
            <>
              <p>AI-Forum이 켜져 있는 PC의 터미널에서 실행하세요.</p>
              <CopyField label="로그인 명령" value={ai.login} />
            </>
          ) : null}
        </div>
      ))}
      <button type="button" disabled={busy} onClick={onCheck} className="btn self-start">
        {busy ? "확인 중" : "다시 확인"}
      </button>
    </div>
  );
}
