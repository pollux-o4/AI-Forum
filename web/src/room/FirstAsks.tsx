interface FirstAsksProps {
  /** 함께 의논할 주제. 서버가 준다. */
  topics: readonly string[];
  /** AI가 둘 이상이면 의논할 주제를, 하나면 요청할 업무를 권한다. */
  together: boolean;
  onPick: (text: string) => void;
}

const ALONE = ["오늘 일정 정리해 줘", "읽지 않은 메일 요약해 줘", "근처 맛집 세 곳 찾아 줘"];

/** 빈 방에서 무엇을 적을지 막막하지 않게. 누르면 입력 칸에 들어가 고쳐 보낼 수 있다. */
export function FirstAsks({ topics, together, onPick }: FirstAsksProps) {
  return (
    <section className="m-auto flex w-full max-w-sm flex-col gap-3 py-8 text-center">
      <h2 className="title">
        {together ? "이런 주제로 시작해 보세요" : "이런 업무를 요청해 보세요"}
      </h2>
      <ul className="flex flex-col gap-2">
        {(together ? topics : ALONE).map((text) => (
          <li key={text}>
            <button
              type="button"
              onClick={() => onPick(text)}
              className="choice min-h-12 w-full px-4 py-2 text-[0.9375rem]"
            >
              {text}
            </button>
          </li>
        ))}
      </ul>
      <p className="hint">
        {together
          ? "누르면 아래 입력 칸에 들어가요. 고쳐서 보낼 수 있어요."
          : "AI를 하나 더 초대하면 서로 논의하고 업무를 나눠요."}
      </p>
    </section>
  );
}
