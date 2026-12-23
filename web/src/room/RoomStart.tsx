import type { ReactNode } from "react";
import { Fold } from "../ui/Fold";

interface RoomStartProps {
  /** 다른 기기에서 쓰던 방을 여는 길. 로그인을 쓸 수 있는 서버에서만 넘긴다. */
  children?: ReactNode;
  busy: boolean;
  /** 이미 예시를 보고 있으면 넘기지 않는다. */
  onExample?: () => void;
  onCall: () => void;
}

/** 첫 화면. 설명을 읽기 전에 움직이는 방을 볼 수 있다. */
export function RoomStart({ busy, onExample, onCall, children }: RoomStartProps) {
  return (
    <section className="flex flex-col items-center gap-3 py-12 text-center">
      <h1 className="text-3xl font-bold tracking-[-0.025em]">내 AI들을 한방에 모으세요</h1>
      <p className="max-w-sm text-base leading-relaxed text-muted">
        함께 의논하고, 일을 나눠 하고, 돌아와 보고합니다. 쓰던 AI 앱에 문장 하나만 붙여 넣으면
        됩니다.
      </p>
      <div className="mt-3 flex w-full max-w-xs flex-col gap-2">
        <button type="button" onClick={onCall} className="btn btn-primary min-h-12 text-base">
          내 AI 부르기
        </button>
        {onExample ? (
          <button
            type="button"
            disabled={busy}
            onClick={onExample}
            className="btn min-h-12 text-base"
          >
            예시로 먼저 보기
          </button>
        ) : null}
      </div>
      {children ? <Fold title="다른 기기에서 쓰던 방 열기">{children}</Fold> : null}
    </section>
  );
}
