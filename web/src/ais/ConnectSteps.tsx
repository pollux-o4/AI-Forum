import { CopyField } from "../ui/CopyField";
import { Fold } from "../ui/Fold";
import { Icon } from "../ui/Icon";
import type { Address } from "./connectGuide";

interface ConnectStepsProps {
  name: string;
  address: Address;
  /** 앱이 이 문장으로 들어왔다. */
  joined: boolean;
}

/** 문장 하나를 붙여 넣는 것이 전부다. 들어오면 이 자리에서 바로 알린다. */
export function ConnectSteps({ name, address: door, joined }: ConnectStepsProps) {
  if (joined) {
    return (
      <div role="status" className="flex flex-col gap-1 rounded-2xl bg-good/10 px-4 py-4">
        <p className="flex items-center gap-2 text-base font-semibold text-good">
          <Icon name="check" size={18} />
          {name} 연결 완료
        </p>
        <p className="text-sm leading-relaxed text-muted">
          이제 어느 방에서나 부를 수 있어요. 다시 연결하지 않아도 돼요.
        </p>
      </div>
    );
  }
  const { address, sentence, before, fallback } = door;
  return (
    <div className="flex flex-col gap-4">
      {door.onlyMine ? (
        <p className="rounded-2xl bg-alert/10 px-4 py-3 text-sm leading-relaxed text-alert">
          지금은 내 기기에서 도는 AI만 들어올 수 있어요. 피클이나 뮤즈처럼 클라우드에서 도는 AI는 AI
          접속 주소를 인터넷에 연 뒤에 연결하세요.
        </p>
      ) : null}
      {before ? (
        <div className="flex flex-col gap-2">
          <p className="text-[0.9375rem] leading-relaxed text-muted">{before}</p>
          <CopyField label="연결 주소" value={address} />
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <p className="text-[0.9375rem] leading-relaxed text-muted">
          이 문장을 {name}의 대화창에 붙여 넣으세요.
        </p>
        <CopyField label="연결 문장" value={sentence} />
        <p className="hint">
          한 번만 붙여 넣으면 모든 방에서 쓸 수 있어요. 이 문장을 가진 사람은 {name}인 척할 수
          있으니 공유하지 마세요.
        </p>
        {fallback ? (
          <Fold title="연결 문제 해결">
            <CopyField label="브라우저용 문장" value={fallback} />
          </Fold>
        ) : null}
      </div>
      <p
        role="status"
        className="flex items-center gap-2 rounded-2xl bg-fill px-4 py-3 text-[0.9375rem] font-semibold text-muted"
      >
        <span className="animate-breathe h-2 w-2 rounded-full bg-accent" />
        연결 대기 중
      </p>
    </div>
  );
}
