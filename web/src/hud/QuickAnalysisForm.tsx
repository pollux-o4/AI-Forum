import type { FormEvent } from "react";
import { TOPIC_LIMIT } from "../protocol/newForum";

interface QuickAnalysisFormProps {
  topic: string;
  onTopicChange: (topic: string) => void;
  onSubmit: () => void;
}

/** 토론을 보지 않고 결과만 받는다. */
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
    </form>
  );
}
