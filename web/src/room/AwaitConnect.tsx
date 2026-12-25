import type { RoomAi } from "../protocol/room";

/** 초대한 AI가 아직 들어오지 않았다. 요청보다 연결이 먼저다. */
export function AwaitConnect({ ai, onOpen }: { ai: RoomAi; onOpen: () => void }) {
  return (
    <section className="m-auto flex w-full max-w-sm flex-col items-center gap-3 py-8 text-center">
      <span className="animate-breathe h-3 w-3 rounded-full bg-accent" />
      <h2 className="title">{ai.name} 연결 대기 중</h2>
      <p className="text-[0.9375rem] leading-relaxed text-balance text-muted">
        연결 문장을 {ai.name}의 대화창에 붙여 넣으면 이 방에 들어와요.
      </p>
      <button type="button" onClick={onOpen} className="btn mt-1">
        연결 문장 다시 받기
      </button>
    </section>
  );
}
