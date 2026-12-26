import type { Analysis, PcAi } from "../protocol/account";
import type { SessionSnapshot } from "../protocol/forum";
import type { Home, Space, SpaceKind } from "../protocol/home";
import type { Room } from "../protocol/room";
import { accountCalls } from "./accountClient";
import { aiCalls } from "./aiClient";
import type { CreateSessionRequest } from "./forumClient";
import { type ClientOptions, createRequester, encodeId } from "./request";

const COLLECTIONS: Record<SpaceKind, string> = {
  forum: "/api/sessions",
  room: "/api/rooms",
  analysis: "/api/analyses",
};

export function createHomeClient(options: ClientOptions = {}) {
  const requester = createRequester(options);
  const { requestJson, requestText, post } = requester;
  return {
    ...accountCalls(requester),
    ...aiCalls(requester),
    getHome: () => requestJson<Home>("/api/home"),
    remove: ({ kind, id }: Pick<Space, "kind" | "id">) =>
      requestText(`${COLLECTIONS[kind]}/${encodeId(id)}`, { method: "DELETE" }),
    createSession: (input: CreateSessionRequest) => post<SessionSnapshot>("/api/sessions", input),
    startSession: (id: string) => post<SessionSnapshot>(`/api/sessions/${encodeId(id)}/start`),
    /** 질문 하나로 방을 열고 PC의 AI와 고른 내 AI에게 바로 묻는다. */
    begin: (question: string, ais: readonly string[], to?: string) =>
      post<Room>("/api/rooms/begin", { question, ais, to }),
    checkPc: () => post<{ pc: PcAi[] }>("/api/pc/check"),
    listAnalyses: () => requestJson<Analysis[]>("/api/analyses"),
    createAnalysis: (topic: string) => post<Analysis>("/api/analyses", { topic }),
  };
}

export type HomeClient = ReturnType<typeof createHomeClient>;
