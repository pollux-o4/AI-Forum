interface StepsProps {
  label: string;
  /** 아직 모르면 비운다. 같은 높이의 자리만 지킨다. */
  steps: readonly { id: string; title: string }[];
  /** 지금 단계. 시작 전이면 -1, 모두 마쳤으면 steps.length 이상. */
  current: number;
}

/** 이보다 많으면 좁은 화면에서 이름이 잘린다. 지금 이름만 한 줄로 남긴다. */
const FIT = 4;

/** 지금 어디쯤이고 얼마나 남았는지 한 줄로 보여 준다. */
export function Steps({ label, steps, current }: StepsProps) {
  const now = steps[current];
  const many = steps.length > FIT;
  return (
    <div className="min-h-7.5 min-w-0">
      {many && now ? (
        <p aria-hidden="true" className="mb-2 text-sm font-semibold sm:hidden">
          {now.title}
          <span className="ml-1.5 font-medium text-faint tabular-nums">
            {current + 1}/{steps.length}
          </span>
        </p>
      ) : null}
      <ol aria-label={label} className="flex min-w-0 gap-1.5">
        {steps.map((step, index) => {
          const done = index < current;
          const active = index === current;
          return (
            <li key={step.id} aria-current={active ? "step" : undefined} className="min-w-0 flex-1">
              <span className="block h-1 overflow-hidden rounded-full bg-fill-strong">
                <span
                  className={`block h-full origin-left rounded-full transition-transform duration-700 ease-soft ${active ? "bg-accent" : "bg-muted"} ${done || active ? "" : "scale-x-0"}`}
                />
              </span>
              <span
                className={`mt-1.5 block truncate text-[0.8125rem] ${many ? "max-sm:sr-only" : ""} ${active ? "font-semibold text-accent" : done ? "text-muted" : "text-faint"}`}
              >
                {step.title}
                {done ? <span className="sr-only"> 완료</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
