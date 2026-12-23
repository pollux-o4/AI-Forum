import type { AiState } from "../protocol/room";
import { CopyField } from "../ui/CopyField";
import { Fold } from "../ui/Fold";
import { Icon } from "../ui/Icon";
import { connectionOf, isLocalOrigin } from "./connectGuide";

interface ConnectStepsProps {
  name: string;
  app: string;
  accessKey: string;
  origin: string;
  state: AiState;
}

/** 문장 하나를 붙여 넣는 것이 전부다. 들어오면 이 자리에서 바로 알린다. */
export function ConnectSteps({ name, app, accessKey, origin, state }: ConnectStepsProps) {
  const { address, sentence, before, fallback } = connectionOf(app, accessKey, origin);
  const joined = state !== "new";
  return (
    <div className="flex flex-col gap-4">
      {isLocalOrigin(origin) ? (
        <p className="rounded-2xl bg-alert/10 px-4 py-3 text-sm leading-relaxed text-alert">
          지금 주소는 이 컴퓨터에서만 열립니다. 클라우드에서 도는 AI를 부르려면 먼저 인터넷에 올려야
          합니다.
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
          다른 사람에게 보이지 마세요. 창을 닫으면 다시 볼 수 없지만, 언제든 새로 만들 수 있습니다.
        </p>
        {fallback && !joined ? (
          <Fold title="연결이 안 되나요?">
            <CopyField label="브라우저로 여는 문장" value={fallback} />
          </Fold>
        ) : null}
      </div>
      <p
        role="status"
        className={`flex items-center gap-2 rounded-2xl px-4 py-3 text-[0.9375rem] font-semibold ${
          joined ? "bg-good/10 text-good" : "bg-fill text-muted"
        }`}
      >
        {joined ? (
          <>
            <Icon name="check" size={18} />
            {name} 들어왔습니다
          </>
        ) : (
          <>
            <span className="animate-breathe h-2 w-2 rounded-full bg-accent" />
            들어오기를 기다리는 중
          </>
        )}
      </p>
    </div>
  );
}
