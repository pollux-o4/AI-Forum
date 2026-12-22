// 트레이드오프 분석 계약 (DATA-002). 순위·추천·뒤집힘 지점은 서버가 계산하고 화면은 그대로 보여 준다.

/** 기준 하나. Decision 안에서 weight는 합이 1인 비중이다. */
export interface Criterion {
  id: string;
  name: string;
  weight: number;
}

/** 대안이 한 기준에서 받은 1~5점과 이유. */
export interface OptionScore {
  criterion_id: string;
  score: number;
  reason: string;
}

export interface DecisionOption {
  id: string;
  title: string;
  summary: string;
  scores: OptionScore[];
  total: number;
  /** 모든 기준에서 같거나 나은 다른 대안이 있으면 그 id. */
  dominated_by?: string;
}

/** 전문가 한 명의 관점과 요지. */
export interface ExpertView {
  lens: string;
  summary: string;
}

/** 기준 하나의 비중을 from_share에서 to_share로 옮기면 추천이 option_id 쪽으로 바뀐다. */
export interface Flip {
  criterion_id: string;
  option_id: string;
  from_share: number;
  to_share: number;
}

export interface Decision {
  topic: string;
  criteria: Criterion[];
  options: DecisionOption[];
  recommended_id: string;
  /** 추천안과 점수가 같은 다른 대안. */
  tied_ids?: string[];
  flips: Flip[];
  views?: ExpertView[];
  caveats?: string[];
}
