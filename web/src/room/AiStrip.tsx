import { type AiState, EXAMPLE_APP, type RoomAi } from "../protocol/room";
import { describeVisits } from "../protocol/visits";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";

const STATES: Record<AiState, { label: string; tone: string; dot: string }> = {
  new: { label: "연결 전", tone: "text-faint", dot: "bg-faint" },
  resting: { label: "준비됨", tone: "text-faint", dot: "bg-good" },
  called: { label: "응답 대기", tone: "text-label", dot: "bg-accent animate-breathe" },
  working: { label: "작업 중", tone: "text-accent", dot: "bg-accent" },
};

/** PC에서 로그인이 풀렸거나 한도에 닿았다. */
const AWAY = { label: "답할 수 없음", tone: "text-alert", dot: "bg-alert" };

/** 서버가 깨울 수 없는 AI는 준비된 것이 아니라 자리에 없다. 언제 오는지를 대신 보인다. */
function statusOf(ai: RoomAi, now: number) {
  if (ai.problem && ai.state === "resting") return AWAY;
  const state = STATES[ai.state];
  if (ai.app === EXAMPLE_APP && ai.state === "resting") return { ...state, label: "예시" };
  if (!ai.companion || ai.state === "new" || ai.state === "working") return state;
  return {
    ...state,
    label: describeVisits(ai, now),
    dot: "bg-faint",
  };
}

interface AiStripProps {
  ais: readonly RoomAi[];
  now: number;
  /** 자리가 다 찼으면 넘기지 않는다. */
  onCall?: () => void;
  onOpen: (ai: RoomAi) => void;
}

/** 방에 있는 AI. 여섯까지라 옆으로 밀지 않고 한눈에 보인다. */
export function AiStrip({ ais, now, onCall, onOpen }: AiStripProps) {
  return (
    <ul aria-label="방에 있는 AI" className="grid grid-cols-4 gap-y-2 sm:grid-cols-7">
      {ais.map((ai) => {
        const state = statusOf(ai, now);
        return (
          <li key={ai.id} className="min-w-0">
            <button
              type="button"
              onClick={() => onOpen(ai)}
              className="choice flex w-full flex-col items-center gap-0.5 bg-transparent px-1 py-2 text-center"
            >
              <span className="relative">
                <Avatar name={ai.name} />
                <span
                  aria-hidden="true"
                  className={`absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full ring-2 ring-canvas ${state.dot}`}
                />
              </span>
              <span className="w-full truncate text-[0.8125rem] font-semibold">{ai.name}</span>
              <span className={`text-xs text-balance ${state.tone}`}>{state.label}</span>
            </button>
          </li>
        );
      })}
      {onCall ? (
        <li>
          <button
            type="button"
            onClick={onCall}
            className="choice flex w-full flex-col items-center gap-0.5 bg-transparent px-1 py-2 text-center text-muted"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-fill">
              <Icon name="plus" size={18} />
            </span>
            <span className="text-[0.8125rem] font-semibold">AI 초대</span>
          </button>
        </li>
      ) : null}
    </ul>
  );
}
