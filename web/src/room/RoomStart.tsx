import { Guide } from "../ui/Guide";

interface RoomStartProps {
  /** 다른 기기에서 쓰던 방을 여는 길. 이미 로그인했으면 넘기지 않는다. */
  signInHref?: string;
  busy: boolean;
  /** 내 PC의 AI가 답하면 예시가 필요 없다. 질문하러 가는 주소를 넘긴다. */
  askHref?: string;
  onExample: () => void;
  onCall: () => void;
}

const STEPS = [
  { title: "질문은 한 번만", body: "방에 적으면 초대한 AI가 모두 읽어요." },
  { title: "AI끼리 의견 교환", body: "서로 반론하고 답하며 의견을 좁혀요." },
  { title: "추천안 하나로 정리", body: "선택하면 업무를 나눠 처리하고 결과를 알려요." },
];

/** 첫 화면. 준비할 것이 없는 예시가 먼저다. */
export function RoomStart({ busy, askHref, onExample, onCall, signInHref }: RoomStartProps) {
  return (
    <section className="mx-auto flex w-full max-w-md flex-col items-center gap-3 py-8 text-center sm:py-14">
      <h1 className="text-3xl leading-tight font-bold tracking-[-0.025em] text-balance">
        이용 중인 AI를 한 방에 모으세요
      </h1>
      <p className="text-base leading-relaxed text-balance text-muted">
        AI마다 따로 묻지 않아도 돼요.
      </p>
      <div className="card my-5 w-full p-5! sm:p-6!">
        <Guide steps={STEPS} />
      </div>
      <div className="flex w-full flex-col gap-2 sm:flex-row-reverse">
        {askHref ? (
          <a href={askHref} className="btn btn-primary min-h-12 text-base sm:flex-1">
            질문하기
          </a>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={onExample}
            className="btn btn-primary min-h-12 text-base sm:flex-1"
          >
            예시 체험
          </button>
        )}
        <button type="button" onClick={onCall} className="btn min-h-12 text-base sm:flex-1">
          내 AI 초대
        </button>
      </div>
      {signInHref ? (
        <a href={signInHref} className="btn btn-plain">
          기존 계정으로 로그인
        </a>
      ) : null}
    </section>
  );
}
