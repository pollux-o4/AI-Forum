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
  );
}
