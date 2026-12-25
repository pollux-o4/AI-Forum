import type { FormEvent } from "react";

interface QuickAnalysisFormProps {
  topic: string;
  hosted: boolean;
  onTopicChange: (topic: string) => void;
  onSubmit: () => void;
}

export const TOPIC_LIMIT = 500;

/** 주제 하나만 적으면 되는 빠른 길. */
export function QuickAnalysisForm(props: QuickAnalysisFormProps) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    props.onSubmit();
  };
  return (
    <form id="quick-analysis" onSubmit={submit} className="flex flex-col gap-2">
      <label htmlFor="quick-topic" className="title">
        어떤 결정이 필요하세요?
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
      <p className="hint">상황, 예산, 기한을 함께 입력하면 더 정확하게 분석해요.</p>
      {props.hosted ? null : (
        <p
          role="status"
          className="mt-2 rounded-2xl bg-fill p-4 text-sm leading-relaxed text-muted"
        >
          이 서버에 AI가 연결되지 않아 분석할 수 없어요. 내 AI로 무료로 이용하거나 예시 포럼을 볼 수
          있어요.
        </p>
      )}
    </form>
  );
}
