import type { Analysis } from "../protocol/account";
import type { SessionSnapshot } from "../protocol/forum";
import type { Home, Space, SpaceKind } from "../protocol/home";
import { accountCalls } from "./accountClient";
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
    getHome: () => requestJson<Home>("/api/home"),
    remove: ({ kind, id }: Pick<Space, "kind" | "id">) =>
      requestText(`${COLLECTIONS[kind]}/${encodeId(id)}`, { method: "DELETE" }),
    createSession: (input: CreateSessionRequest) => post<SessionSnapshot>("/api/sessions", input),
    startSession: (id: string) => post<SessionSnapshot>(`/api/sessions/${encodeId(id)}/start`),
    listAnalyses: () => requestJson<Analysis[]>("/api/analyses"),
    createAnalysis: (topic: string) => post<Analysis>("/api/analyses", { topic }),
  };
}

export type HomeClient = ReturnType<typeof createHomeClient>;
