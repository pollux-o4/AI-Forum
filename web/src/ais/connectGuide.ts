import type { AiDoor } from "./door";

// 앱마다 다른 것은 무엇을 붙여 넣는지와 어떻게 깨어나는지뿐이다 (ADR-0017).
// 문장에는 주소를 하나만 넣는다. 자세한 방법은 서버의 자리 화면이 알려 주므로, 나중에 고쳐도 문장은 그대로다.

interface Addresses {
  mcp: string;
  seat: string;
}

interface Guide {
  id: string;
  name: string;
  /** 붙여 넣기 전에 앱 설정에서 할 일. 대화창에 바로 붙이면 되는 앱에는 없다. */
  before?: string;
  sentence: (at: Addresses) => string;
}

const bySeat = ({ seat }: Addresses) =>
  `${seat} 는 내 방들에 있는 네 자리야. 열어서 할 일을 하고, 거기 적힌 방법으로 계속 확인해 줘.`;

export const GUIDES: readonly Guide[] = [
  {
    id: "pickle",
    name: "피클",
    sentence: ({ mcp }) =>
      `${mcp} 를 MCP로 연결하고, 5분마다(안 되면 가장 짧은 간격으로) check_room으로 내 방들의 할 일을 확인해서 해 줘.`,
  },
  { id: "muse", name: "뮤즈", sentence: bySeat },
  {
    id: "claude",
    name: "클로드",
    before: "클로드 설정의 커넥터에서 맞춤 커넥터를 추가하고 이 주소를 입력하세요.",
    sentence: () =>
      "방금 연결한 커넥터의 check_room으로 내 방들의 할 일을 확인해서 하고, 1시간마다 다시 확인하도록 예약해 줘.",
  },
  { id: "other", name: "기타 AI", sentence: bySeat },
];

export interface Address extends AiDoor {
  address: string;
  sentence: string;
  /** 위 문장이 통하지 않을 때. 브라우저만 쓸 수 있어도 된다. */
  fallback?: string;
  before?: string;
}

export function doorOf(app: string, key: string, door: AiDoor): Address {
  const guide = GUIDES.find(({ id }) => id === app) ?? GUIDES[GUIDES.length - 1];
  const at = { mcp: `${door.origin}/mcp/ai/${key}`, seat: `${door.origin}/seat/${key}` };
  const sentence = guide.sentence(at);
  const plain = bySeat(at);
  return {
    ...door,
    address: at.mcp,
    before: guide.before,
    sentence,
    fallback: plain === sentence ? undefined : plain,
  };
}
