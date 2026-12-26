// 로비·로그인 화면이 쓰는 HomeClient의 메모리 대역.

import type { LoginConnection } from "../src/LoginApp";
import type { Account, Analysis, PcAi, SignInMethod } from "../src/protocol/account";
import type { Companion } from "../src/protocol/companion";
import type { Home, Space } from "../src/protocol/home";
import type { HomeClient } from "../src/sync/homeClient";
import { RequestError } from "../src/sync/request";
import type { LobbyConnection } from "../src/useLobby";
import { fakeAccount } from "./fakeAccount";
import { fakeAis } from "./fakeAis";
import { decision, frameAt, MOMENTS, starters } from "./moments";

const BASE_TIME = Date.parse("2026-12-25T09:00:00Z");
const minsAgo = (m: number) => new Date(BASE_TIME - m * 60_000).toISOString();

export const sampleSpaces: Space[] = [
  {
    kind: "room",
    id: "room-trip",
    title: "주말 여행 방",
    at: minsAgo(4),
    yours: 2,
    ais: ["피클", "뮤즈"],
    open: 3,
  },
  {
    kind: "forum",
    id: "forum-job",
    title: "이직할까, 남을까",
    at: minsAgo(18),
    status: "running",
    stage: "panel",
    venue: "hd2d_hall",
  },
  {
    kind: "analysis",
    id: "analysis-office",
    title: "사무실을 구할까, 재택을 유지할까?",
    at: minsAgo(120),
    pick: "부분 재택",
  },
  {
    kind: "forum",
    id: "forum-done",
    title: "점심 메뉴 정하기",
    at: minsAgo(1500),
    status: "completed",
    stage: "qa",
    venue: "twilight_studio",
  },
];

export const manySpaces: Space[] = Array.from({ length: 12 }, (_, index): Space => {
  const kinds: Space["kind"][] = ["forum", "room", "analysis"];
  const kind = kinds[index % kinds.length];
  const id = `${kind}-${index + 1}`;
  const at = minsAgo(10 + index * 25);
  if (kind === "forum") {
    return {
      kind,
      id,
      title: `토론 ${index + 1}`,
      at,
      status: index % 2 === 0 ? "paused" : "completed",
      stage: "panel",
      venue: index % 2 === 0 ? "cyber_neon" : "hd2d_hall",
    };
  }
  if (kind === "room") {
    return { kind, id, title: `AI 방 ${index + 1}`, at, ais: ["피클"], open: 1 };
  }
  return { kind, id, title: `분석 ${index + 1}`, at, pick: "대안 A" };
});

const defaultSignIn: SignInMethod[] = ["kakao", "google"];

export interface HomeSituation {
  spaces?: Space[];
  credits?: number;
  canBuy?: boolean;
  kept?: boolean;
  email?: string;
  signIn?: SignInMethod[];
  /** true면 첫 목록 요청이 실패하고, 다시 시도하면 성공한다. */
  failHomeOnce?: boolean;
  /** 지우기 요청을 실패시킨다. */
  failRemove?: string;
  /** 내 PC에 있는 AI. */
  pc?: PcAi[];
  /** 한 번 연결해 둔 AI. */
  ais?: Companion[];
}

export function fakeHome(situation: HomeSituation = {}): {
  lobby: LobbyConnection;
  login: (back?: string) => LoginConnection;
  go: (href: string) => void;
  navigated: string[];
} {
  let serial = 0;
  let used = 0;
  let failNextHome = situation.failHomeOnce ?? false;
  const navigated: string[] = [];
  const go = (href: string) => {
    navigated.push(href);
  };

  let spaces = structuredClone(situation.spaces ?? sampleSpaces);
  const analyses = new Map<string, Analysis>(
    spaces
      .filter((item): item is Extract<Space, { kind: "analysis" }> => item.kind === "analysis")
      .map((item) => [
        item.id,
        { id: item.id, decision: { ...decision, topic: item.title }, created_at: item.at },
      ]),
  );

  let pc = situation.pc ?? null;
  const companions = fakeAis(situation.ais);
  const account = (): Account => ({
    ...fakeAccount({
      credits: situation.credits,
      used,
      canBuy: situation.canBuy,
      signIn: situation.signIn ?? defaultSignIn,
      pc,
      ais: companions.list(),
    }),
    kept: situation.kept ?? false,
    email: situation.email ?? (situation.kept ? "user@example.com" : ""),
  });

  const home = (): Home => ({
    account: account(),
    starters,
    spaces: structuredClone(spaces),
  });

  const spend = (cost: number) => {
    if (situation.credits !== undefined && situation.credits - used < cost) {
      throw new RequestError("이번 달 이용량을 모두 사용했어요.", "allowance_spent");
    }
    used += cost;
  };

  const client: HomeClient = {
    ...companions.calls,
    getAccount: async () => account(),
    signOut: async () => "",
    deleteAccount: async () => "",
    createAccountKey: async () => ({ key: "EXAMPLEKEY7Q2M" }),
    restoreAccount: async () => account(),
    checkout: async () => ({ url: "#checkout" }),
    openPortal: async () => ({ url: "#portal" }),
    getHome: async () => {
      if (failNextHome) {
        failNextHome = false;
        throw new Error("Failed to fetch");
      }
      return home();
    },
    remove: async ({ kind, id }) => {
      if (situation.failRemove) throw new Error(situation.failRemove);
      spaces = spaces.filter((item) => !(item.kind === kind && item.id === id));
      return "";
    },
    createSession: async (input) => {
      const snap = structuredClone(frameAt(MOMENTS.draft));
      snap.session.id = `forum-new-${++serial}`;
      snap.session.topic = input.topic ?? snap.session.topic;
      return snap;
    },
    startSession: async (id) => {
      const snap = structuredClone(frameAt(MOMENTS.opening));
      snap.session.id = id;
      snap.session.status = "running";
      return snap;
    },
    begin: async (question) => ({ id: `room-new-${++serial}`, title: question, auto: false }),
    checkPc: async () => {
      pc = (pc ?? []).map(({ id, name }) => ({ id, name, ready: true }));
      return { pc };
    },
    listAnalyses: async () => structuredClone([...analyses.values()]),
    createAnalysis: async (topic) => {
      spend(account().costs.quick);
      const id = `analysis-${++serial}`;
      const made: Analysis = {
        id,
        decision: { ...decision, topic },
        created_at: new Date(BASE_TIME).toISOString(),
      };
      analyses.set(id, made);
      spaces = [
        { kind: "analysis", id, title: topic, at: made.created_at, pick: "부분 재택" },
        ...spaces,
      ];
      return structuredClone(made);
    },
  };

  return {
    go,
    navigated,
    lobby: {
      client,
      boot: Promise.resolve(failNextHome ? null : home()),
      go,
    },
    login: (back = "/") => ({
      client,
      boot: Promise.resolve(account()),
      back,
      go,
    }),
  };
}
