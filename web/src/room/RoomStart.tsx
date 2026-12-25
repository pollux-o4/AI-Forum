interface RoomStartProps {
  /** 다른 기기에서 쓰던 방을 여는 길. 이미 로그인했으면 넘기지 않는다. */
  signInHref?: string;
  busy: boolean;
  /** 이미 예시를 보고 있으면 넘기지 않는다. */
  onExample?: () => void;
  onCall: () => void;
}

/** 첫 화면. 설명을 읽기 전에 움직이는 방을 볼 수 있다. */
export function RoomStart({ busy, onExample, onCall, signInHref }: RoomStartProps) {
  return (
    <section className="flex flex-col items-center gap-3 py-12 text-center">
      <h1 className="text-3xl font-bold tracking-[-0.025em]">내 AI를 한곳에서 관리하세요</h1>
      <p className="max-w-sm text-base leading-relaxed text-muted">
        함께 논의하고 업무를 분담한 뒤 결과를 보고해요. 문장 하나로 연결할 수 있어요.
      </p>
      <div className="mt-3 flex w-full max-w-xs flex-col gap-2">
        <button type="button" onClick={onCall} className="btn btn-primary min-h-12 text-base">
          내 AI 초대
        </button>
        {onExample ? (
          <button
            type="button"
            disabled={busy}
            onClick={onExample}
            className="btn min-h-12 text-base"
          >
            예시 체험
          </button>
        ) : null}
      </div>
      {signInHref ? (
        <a href={signInHref} className="btn btn-plain">
          기존 계정으로 로그인
        </a>
      ) : null}
    </section>
  );
}
