import type { ReactNode } from "react";
import type { RoomAi } from "../protocol/room";
import { describeArrivals } from "../protocol/visits";

interface LateVoicesProps {
  children: ReactNode;
  busy: boolean;
  /** 아직 고르기 전에만 다시 정리할 수 있다. */
  onReconsider?: () => void;
}

/** 추천안이 나온 뒤에 온 의견(FORUM-016). 고르던 자리가 밀리지 않게 추천안 아래에 놓는다. */
export function LateVoices({ children, busy, onReconsider }: LateVoicesProps) {
  return (
    <section aria-label="추천안 뒤에 온 의견" className="flex flex-col gap-3">
      <h3 className="hint">추천안 뒤에 온 의견</h3>
      {children}
      {onReconsider ? (
        <button type="button" disabled={busy} onClick={onReconsider} className="btn self-start">
          이 의견까지 반영해 다시 정리
        </button>
      ) : null}
    </section>
  );
}

/** 기다리지 않는 AI가 언제 의견을 더하는지. */
export function StillToCome({ ais, now }: { ais: readonly RoomAi[]; now: number }) {
  return (
    <p className="text-sm leading-relaxed text-muted">
      <b className="font-semibold">{describeArrivals(ais, now)}</b> 의견은 나중에 도착해요.
    </p>
  );
}
