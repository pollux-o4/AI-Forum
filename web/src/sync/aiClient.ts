import type { Companion, Connection } from "../protocol/companion";
import { encodeId, type Requester } from "./request";

const AIS = "/api/ais";

/** 내 AI에 하는 일. 로비와 방이 함께 쓴다. */
export const aiCalls = ({ requestJson, requestText, post }: Requester) => ({
  listAis: async () => (await requestJson<{ ais: Companion[] }>(AIS)).ais,
  connectAi: (name: string, app: string) => post<Connection>(AIS, { name, app }),
  renewAi: (id: string) => post<Connection>(`${AIS}/${encodeId(id)}/key`),
  disconnectAi: (id: string) => requestText(`${AIS}/${encodeId(id)}`, { method: "DELETE" }),
});

export type AiClient = ReturnType<typeof aiCalls>;
