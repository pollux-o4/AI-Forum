interface GuideProps {
  steps: readonly { id?: string; title: string; body: string }[];
}

/** 앞으로 일어날 일을 순서대로. 처음 온 사람이 시작 전에 끝을 그려 볼 수 있다. */
export function Guide({ steps }: GuideProps) {
  return (
    <ol className="flex flex-col gap-5 text-left">
      {steps.map(({ title, id = title, body }, index) => (
        <li key={id} className="flex gap-4">
          <span
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-fill-strong text-sm font-semibold text-muted tabular-nums"
          >
            {index + 1}
          </span>
          <span className="min-w-0">
            <b className="block text-[0.9375rem] leading-8 font-semibold">{title}</b>
            <span className="block text-[0.9375rem] leading-relaxed text-muted">{body}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
