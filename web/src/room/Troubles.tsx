import type { Ask } from "../protocol/room";

interface TroublesProps {
  ask: Ask;
  busy: boolean;
  onRetry: () => void;
}

/** 답하지 못한 이유와 할 일. 남은 AI가 있으면 이어서 하므로 이유만 알린다. */
export function Troubles({ ask, busy, onRetry }: TroublesProps) {
  // 같은 앱의 둘이 같은 이유로 막히면 한 번만 말한다.
  const reasons = [...new Set(ask.troubles?.map(({ gist }) => gist))];
  return (
    <>
      {reasons.map((reason) => (
        <p key={reason} className="text-[0.9375rem] leading-relaxed">
          {reason}
          {ask.stuck ? null : <span className="text-muted"> 나머지 AI로 계속해요.</span>}
        </p>
      ))}
      {ask.stuck ? (
        <button
          type="button"
          disabled={busy}
          onClick={onRetry}
          className="btn btn-primary max-sm:w-full sm:self-start"
        >
          다시 시도
        </button>
      ) : null}
    </>
  );
}
