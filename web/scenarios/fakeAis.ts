// 한 번 연결해 둔 AI의 메모리 대역. 로비와 방이 함께 쓴다.
import type { Companion } from "../src/protocol/companion";
import type { AiClient } from "../src/sync/aiClient";

export function fakeAis(first: readonly Companion[] = []): {
  list: () => Companion[];
  calls: AiClient;
} {
  let ais = [...first];
  let asked = 0;
  return {
    list: () => ais,
    calls: {
      /** 새로 연결한 AI는 두 번째로 물을 때 들어와 있다. */
      listAis: async () => {
        if (++asked > 1) {
          ais = ais.map((ai) =>
            ai.id.startsWith("ai-new") ? { ...ai, seen_at: new Date().toISOString() } : ai,
          );
        }
        return ais;
      },
      connectAi: async (name, app) => {
        const ai = { id: `ai-new-${ais.length}`, name, app, rooms: 0 };
        ais = [...ais, ai];
        return { ai, key: "EXAMPLEKEY1234" };
      },
      renewAi: async (id) => {
        const ai = ais.find((item) => item.id === id) as Companion;
        return { ai, key: "RENEWEDKEY5678" };
      },
      disconnectAi: async (id) => {
        ais = ais.filter((ai) => ai.id !== id);
        return "";
      },
    },
  };
}
