import type { FormEvent } from "react";
import type { Analysis } from "../protocol/account";

interface QuickAnalysisFormProps {
  topic: string;
  hosted: boolean;
  analyses: readonly Analysis[];
  onTopicChange: (topic: string) => void;
  onSubmit: () => void;
  onOpen: (analysis: Analysis) => void;
}

export const TOPIC_LIMIT = 500;

/** 주제 하나만 적으면 되는 빠른 길. */
export function QuickAnalysisForm(props: QuickAnalysisFormProps) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    props.onSubmit();
  };
  return (
    <div className="flex flex-col gap-7">
      <form id="quick-analysis" onSubmit={submit} className="flex flex-col gap-2">
        <label htmlFor="quick-topic" className="title">
          무엇을 결정하고 싶나요?
        </label>
        <textarea
          id="quick-topic"
          value={props.topic}
          maxLength={TOPIC_LIMIT}
          rows={3}
          onChange={(event) => props.onTopicChange(event.target.value)}
          placeholder="예: 3명 팀인데 사무실을 구할까, 재택을 유지할까? 예산은 월 100만 원이야."
          className="field py-3 leading-relaxed"
        />
        <p className="hint">상황, 예산, 기한을 함께 적으면 더 맞는 답을 받습니다.</p>
        {props.hosted ? null : (
          <p
            role="status"
            className="mt-2 rounded-2xl bg-fill p-4 text-sm leading-relaxed text-muted"
          >
            아직 이 서버에 AI가 연결되지 않아 바로 분석할 수 없습니다. 내 AI로 무료로 쓰거나 예시
            포럼을 볼 수 있습니다.
          </p>
        )}
      </form>
      {props.analyses.length > 0 ? (
        <section>
          <h3 className="title">지난 분석</h3>
          <ul className="mt-3 flex flex-col gap-2">
            {props.analyses.map((analysis) => {
              const { decision } = analysis;
              const best = decision.options.find((item) => item.id === decision.recommended_id);
              return (
                <li key={analysis.id}>
                  <button
                    type="button"
                    onClick={() => props.onOpen(analysis)}
                    className="choice w-full p-4"
                  >
                    <span className="line-clamp-1 text-[0.9375rem] font-semibold">
                      {decision.topic}
                    </span>
                    <span className="hint mt-1 line-clamp-1">추천: {best?.title}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
