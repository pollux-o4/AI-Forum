interface FirstAsksProps {
  /** AI가 둘 이상이면 의논할 일을, 하나면 맡길 일을 권한다. */
  together: boolean;
  onPick: (text: string) => void;
}

const TOGETHER = [
  "이번 주말에 뭐 하면 좋을까?",
  "새 노트북, 어떤 걸 살까?",
  "여행 준비를 나눠서 해 줘",
];
const ALONE = ["오늘 일정 정리해 줘", "읽지 않은 메일 요약해 줘", "근처 맛집 세 곳 찾아 줘"];

/** 빈 방에서 무엇을 적을지 막막하지 않게. 누르면 입력 칸에 들어가 고쳐 보낼 수 있다. */
export function FirstAsks({ together, onPick }: FirstAsksProps) {
  return (
    <section className="m-auto flex w-full max-w-sm flex-col gap-3 py-8 text-center">
      <h2 className="title">{together ? "무엇을 함께 정해 볼까요?" : "무엇을 맡겨 볼까요?"}</h2>
      <ul className="flex flex-col gap-2">
        {(together ? TOGETHER : ALONE).map((text) => (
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
      {together ? null : <p className="hint">AI가 둘이 되면 서로 의논하고 일을 나눕니다.</p>}
    </section>
  );
}
