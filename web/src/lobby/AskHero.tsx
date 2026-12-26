import type { ReactNode } from "react";
import { ComposerField } from "../ui/Composer";
import { useDraft } from "../useDraft";

export interface HeroWords {
  title: string;
  lead: string;
  label: string;
  placeholder: string;
  /** 적을 수 있는 글자 수. */
  limit: number;
}

interface AskHeroProps {
  words: HeroWords;
  starters: readonly { id: string; title: string; topic: string }[];
  /** 시작하면 어떻게 되는지. 누가 답하는지, 쓰는 이용량이나 예시임을 미리 알린다. */
  note?: ReactNode;
  /** 누구에게 더 물을지. */
  guests?: ReactNode;
  /** 다르게 시작하는 길의 이름. */
  otherWay: string;
  busy?: boolean;
  /** 적은 그대로 바로 시작한다. 실패하면 false, 적은 글이 남는다. */
  onStart: (topic: string) => Promise<boolean>;
  /** 결과만 보거나 무대와 연사를 직접 고른다. */
  onChoose: (topic: string) => void;
  /** 새로 시작하러 왔으면 바로 적을 수 있게 한다. */
  autoFocus?: boolean;
}

/** 로비에서 가장 먼저 할 일. 적고 시작하면 끝이다(ADR-0027). */
export function AskHero(props: AskHeroProps) {
  const { words, starters, onStart, onChoose, busy, autoFocus } = props;
  const draft = useDraft(onStart);
  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col items-center gap-4 pt-10 pb-12 text-center sm:pt-20 sm:pb-20">
      <h1 className="text-[2rem] leading-tight font-bold tracking-[-0.03em] sm:text-5xl">
        {words.title}
      </h1>
      <p className="text-base text-balance text-muted sm:text-lg">{words.lead}</p>
      <div className="hero-composer mt-3 w-full text-left">
        <ComposerField
          label={words.label}
          placeholder={words.placeholder}
          submitLabel={busy ? "시작 중" : "시작"}
          autoFocus={autoFocus}
          busy={busy}
          maxLength={words.limit}
          draft={draft}
        />
      </div>
      <ul aria-label="추천 주제" className="flex flex-wrap justify-center gap-2">
        {starters.map((starter) => (
          <li key={starter.id}>
            <button
              type="button"
              aria-pressed={draft.trimmed === starter.topic}
              onClick={() => draft.setValue(starter.topic)}
              className={`btn ${draft.trimmed === starter.topic ? "btn-tint" : "text-muted"}`}
            >
              {starter.title}
            </button>
          </li>
        ))}
      </ul>
      {props.guests}
      <div className="flex min-h-10 flex-wrap items-center justify-center gap-x-1 text-sm text-muted">
        {props.note}
        <button type="button" onClick={() => onChoose(draft.trimmed)} className="btn btn-plain">
          {props.otherWay}
        </button>
      </div>
    </section>
  );
}
