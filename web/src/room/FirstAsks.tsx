interface FirstAsksProps {
  /** 권할 말. 서버가 준다. */
  topics: readonly string[];
  onPick: (text: string) => void;
}

/** 빈 방에서 무엇을 적을지 막막하지 않게. 누르면 입력 칸에 들어가 고쳐 보낼 수 있다. */
export function FirstAsks({ topics, onPick }: FirstAsksProps) {
  return (
    <section className="m-auto flex w-full max-w-sm flex-col gap-3 py-8 text-center">
      <h2 className="title">이렇게 말해 보세요</h2>
      <ul className="flex flex-col gap-2">
        {topics.map((text) => (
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
    </section>
  );
}
