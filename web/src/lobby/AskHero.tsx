import type { Starter } from "../protocol/home";
import { Composer } from "../ui/Composer";

interface AskHeroProps {
  starters: readonly Starter[];
  /** 적은 글을 남긴 채 창을 연다. */
  onAsk: (first: Pick<Starter, "topic"> & Partial<Starter>) => void;
  /** 새로 시작하러 왔으면 바로 적을 수 있게 한다. */
  autoFocus?: boolean;
}

/** 로비에서 가장 먼저 할 일. 적거나, 고르거나. */
export function AskHero({ starters, onAsk, autoFocus }: AskHeroProps) {
  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col items-center gap-4 pt-10 pb-12 text-center sm:pt-20 sm:pb-20">
      <h1 className="text-[2rem] leading-tight font-bold tracking-[-0.03em] sm:text-5xl">
        무엇을 결정하고 싶나요?
      </h1>
      <p className="text-base text-balance text-muted sm:text-lg">
        관점이 다른 AI들이 토론하고, 추천안을 정리해 드립니다.
      </p>
      <div className="hero-composer mt-3 w-full text-left">
        <Composer
          label="결정할 일"
          placeholder="예: 전세로 살까, 집을 살까?"
          submitLabel="시작"
          autoFocus={autoFocus}
          onSubmit={(topic) => {
            onAsk({ topic });
            return false; // 창을 닫고 돌아와도 적은 글이 남는다.
          }}
        />
      </div>
      <ul aria-label="이런 고민으로 시작해 보세요" className="flex flex-wrap justify-center gap-2">
        {starters.map((starter) => (
          <li key={starter.id}>
            <button type="button" onClick={() => onAsk(starter)} className="btn text-muted">
              {starter.title}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
