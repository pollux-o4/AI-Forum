// 서버를 흉내 내는 연결. 진행은 녹화를 한 장면씩 넘기고, 질문·간섭은 메모리에서 바꾼다.
import type { ForumClient, ForumConnection } from "../src/connection";
import {
  type ControlMode,
  type ForumStage,
  PROTOCOL_SCHEMA_VERSION,
  type QaBoardItem,
  type SessionSnapshot,
  type StageEvent,
  type WsMessageType,
} from "../src/protocol/forum";
import type { WebSocketLike } from "../src/sync/liveSocket";
import { RequestError } from "../src/sync/request";
import { fakeAccount } from "./fakeAccount";
import {
  answer,
  answerEvent,
  decision,
  frameAt,
  LAST_FRAME,
  MOMENTS,
  type Moment,
  presets,
} from "./moments";

type Request = keyof ForumClient;

/** 상황 하나. 정하지 않은 것은 평범한 상태다. */
export interface Situation {
  moment?: Moment;
  paused?: boolean;
  mode?: ControlMode;
  /** 실시간 연결이 계속 끊긴다. */
  offline?: boolean;
  /** 아직 포럼이 하나도 없다. */
  empty?: boolean;
  /** 이번 달 남은 이용량. 없으면 서비스의 AI가 연결되지 않은 서버다. */
  credits?: number;
  /** 결제가 열려 있다. */
  canBuy?: boolean;
  /** 남이 연 포럼을 주소로 열었다. */
  watching?: boolean;
  /** 끝나지 않는 요청. 기다리는 화면을 붙잡아 둔다. */
  waiting?: readonly Request[];
  /** 실패하는 요청과 서버가 준 이유. */
  failing?: Partial<Record<Request, string>>;
  /** 마지막으로 데이터를 손본다. 긴 글·많은 항목처럼 녹화에 없는 극단값에만 쓴다. */
  adjust?: (snapshot: SessionSnapshot) => SessionSnapshot;
}

const forever = new Promise<never>(() => {});

export function fakeConnection(situation: Situation = {}): ForumConnection {
  const { waiting = [], failing = {}, adjust = (same) => same } = situation;
  let frame = MOMENTS[situation.moment ?? "opening"];
  let serial = 0;
  const sockets = new Set<WebSocketLike>();

  const stamp = () => new Date(Date.now() + ++serial).toISOString();
  const initial = frameAt(frame);
  if (situation.paused) initial.session.status = "paused";
  if (situation.mode) initial.session.control_mode = situation.mode;
  let now = adjust(initial);

  const change = (
    patch: Partial<SessionSnapshot>,
    session: Partial<SessionSnapshot["session"]> = {},
  ) => {
    now = { ...now, ...patch, session: { ...now.session, ...session, updated_at: stamp() } };
    return now;
  };

  /** 서버를 부르는 모든 요청이 지나는 길: 붙잡기와 실패를 한곳에서 정한다. */
  const reply = async <T>(name: Request, make: () => T): Promise<T> => {
    if (waiting.includes(name)) return forever;
    const reason = failing[name];
    if (reason) throw new Error(reason);
    return structuredClone(make());
  };

  const push = (type: WsMessageType, payload: unknown) => {
    const data = JSON.stringify({
      type,
      session_id: now.session.id,
      schema_version: PROTOCOL_SCHEMA_VERSION,
      payload,
      timestamp: stamp(),
    });
    for (const socket of sockets) socket.onmessage?.(new MessageEvent("message", { data }));
  };

  /** 화면이 이미 받은 발언은 지우지 않고, 녹화의 다음 장면에서 새 발언만 이어 붙인다. */
  const advance = () => {
    if (frame === LAST_FRAME) return now;
    const known = new Set(now.stage_events?.map((event) => event.id));
    frame += 1;
    const next = frameAt(frame);
    return change(
      {
        stage_events: [
          ...(now.stage_events ?? []),
          ...(next.stage_events ?? []).filter((event) => !known.has(event.id)).map(renumber),
        ],
        issue_summaries: next.issue_summaries,
        proceedings: next.proceedings,
      },
      {
        status: next.session.status,
        current_phase_index: next.session.current_phase_index,
        current_stage: next.session.current_stage,
        proceedings: next.proceedings,
      },
    );
  };
  const renumber = (event: StageEvent, offset: number): StageEvent => ({
    ...event,
    seq: Math.max(0, ...(now.stage_events ?? []).map(({ seq }) => seq)) + 1 + offset,
  });
  const speak = (event: StageEvent) =>
    change({ stage_events: [...(now.stage_events ?? []), renumber(event, 0)] });

  const changeItem = (id: string, edit: (item: QaBoardItem) => QaBoardItem): QaBoardItem => {
    const item = now.qa_items?.find((candidate) => candidate.id === id);
    if (!item) throw new Error("404 not found");
    const edited = { ...edit(item), updated_at: stamp() };
    change({ qa_items: now.qa_items?.map((other) => (other.id === id ? edited : other)) });
    return edited;
  };

  const newForum = (topic?: string, id = `new-${++serial}`): SessionSnapshot => {
    frame = MOMENTS.draft;
    const draft = frameAt(frame);
    now = { ...draft, session: { ...draft.session, id, topic: topic ?? draft.session.topic } };
    return change({}, {});
  };

  const { credits, canBuy } = situation;
  let used = 0;
  const account = () => fakeAccount({ credits, used, canBuy });
  const spend = (cost: number) => {
    if ((credits ?? 0) - used < cost)
      throw new RequestError("이번 달 이용량을 모두 썼습니다.", "allowance_spent");
    used += cost;
  };

  const client: ForumClient = {
    getAccount: () => reply("getAccount", account),
    getBoot: () =>
      reply("getBoot", () => ({
        account: account(),
        presets,
        sessions: situation.empty || situation.watching ? [] : [now.session],
        snapshot: now,
      })),
    signOut: () => reply("signOut", () => ""),
    createAccountKey: () => reply("createAccountKey", () => ({ key: "EXAMPLEKEY7Q2M" })),
    restoreAccount: () => reply("restoreAccount", account),
    checkout: () => reply("checkout", () => ({ url: "#" })),
    openPortal: () => reply("openPortal", () => ({ url: "#" })),
    listAnalyses: () => reply("listAnalyses", () => []),
    createAnalysis: (topic) =>
      reply("createAnalysis", () => {
        spend(account().costs.quick);
        return {
          id: `analysis-${++serial}`,
          decision: { ...decision, topic },
          created_at: stamp(),
        };
      }),
    inviteGuest: () => reply("inviteGuest", () => ({ code: "EXAMPLECODE", expires_at: stamp() })),
    listGuests: () => reply("listGuests", () => []),

    listPresets: () => reply("listPresets", () => presets),
    listSessions: () =>
      reply("listSessions", () => (situation.empty || situation.watching ? [] : [now.session])),
    getSnapshot: () => reply("getSnapshot", () => now),
    createSession: (input) =>
      reply("createSession", () => {
        newForum(input.topic);
        return change(
          {},
          {
            engine: input.engine === "hosted" ? "light" : "demo",
            venue_theme: input.venue_theme,
            participants: input.participants ?? now.session.participants,
          },
        );
      }),
    createSpinOff: (_, topic) => reply("createSpinOff", () => newForum(topic)),
    startSession: () =>
      reply("startSession", () => {
        if (now.session.engine === "light") spend(account().costs.forum);
        return change({}, { status: "running" });
      }),
    stepSession: () => reply("stepSession", advance),
    setControlMode: (_, control_mode) =>
      reply("setControlMode", () => change({}, { control_mode })),
    getProceedingsMarkdown: () => reply("getProceedingsMarkdown", () => `# ${now.session.topic}\n`),

    sendIntervention: (_, { kind, content, payload }) =>
      reply("sendIntervention", () => {
        const { session } = now;
        switch (kind) {
          case "pause":
            return change({}, { status: "paused" });
          case "resume":
            return change({}, { status: "running" });
          case "user_speech":
            return speak({
              ...answerEvent,
              id: `user-${++serial}`,
              speaker_id: "user",
              speech_act: "claim",
              body: content ?? "",
              inner_thought: undefined,
            });
          case "insert_phase": {
            const phases = [...session.blueprint.phases];
            const template = phases[session.current_phase_index];
            phases.splice(session.current_phase_index + 1, 0, {
              ...template,
              id: `inserted-${++serial}`,
              title: content ?? template.title,
              stage: (payload?.stage as ForumStage | undefined) ?? template.stage,
            });
            return change({}, { blueprint: { ...session.blueprint, phases } });
          }
          default:
            return change({}, {});
        }
      }),

    submitQaItem: (_, { kind, prompt, issue_id }) =>
      reply("submitQaItem", () => {
        const item: QaBoardItem = {
          id: `qa-${++serial}`,
          kind,
          prompt,
          issue_id,
          upvotes: 0,
          status: "open",
        };
        change({ qa_items: [...(now.qa_items ?? []), item] });
        return item;
      }),
    addQaContribution: (_, id, input) =>
      reply("addQaContribution", () =>
        changeItem(id, (item) => ({
          ...item,
          contributions: [
            ...(item.contributions ?? []),
            { id: `contribution-${++serial}`, author_id: "user", ...input },
          ],
        })),
      ),
    upvoteQaItem: (_, id, { delta }) =>
      reply("upvoteQaItem", () =>
        changeItem(id, (item) => ({ ...item, upvotes: item.upvotes + delta })),
      ),
    mergeQaItems: (_, targetId, sourceId) =>
      reply("mergeQaItems", () => {
        const source = changeItem(sourceId, (item) => ({ ...item, status: "merged" }));
        return changeItem(targetId, (item) => ({
          ...item,
          upvotes: item.upvotes + source.upvotes,
          contributions: [...(item.contributions ?? []), ...(source.contributions ?? [])],
          merged_from: [...(item.merged_from ?? []), sourceId],
        }));
      }),
    deferQaItem: (_, id) =>
      reply("deferQaItem", () => changeItem(id, (item) => ({ ...item, status: "deferred" }))),
    answerQaItem: (_, id) =>
      reply("answerQaItem", () => {
        const item = changeItem(id, (open) => ({ ...open, status: "answered", answer }));
        speak({ ...answerEvent, id: `answer-${++serial}` });
        push("stage_event", now.stage_events?.at(-1));
        return item;
      }),
  };

  const openSocket = (): WebSocketLike => {
    const socket: WebSocketLike = {
      onopen: null,
      onmessage: null,
      onclose: null,
      close: () => sockets.delete(socket),
    };
    setTimeout(() => {
      if (situation.offline) {
        socket.onclose?.(new CloseEvent("close"));
        return;
      }
      sockets.add(socket);
      socket.onopen?.(new Event("open"));
      push("snapshot", now);
    });
    return socket;
  };

  // 스토리의 주소를 앱이 바꾸지 못하게 한다.
  return {
    client,
    openSocket,
    address: { read: () => (situation.watching ? now.session.id : null), write: () => {} },
  };
}
