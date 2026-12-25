import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import type { ForumClient } from "./connection";
import { isPlaying, type PlaybackStep, toPlay, toSpeakOnce, toStop } from "./playback";
import type {
  ContributionKind,
  FollowUp,
  ForumStage,
  QaBoardItem,
  SessionSnapshot,
  StageCommand,
} from "./protocol/forum";
import { toIntervention } from "./sessionErrors";
import { saveMarkdown } from "./sessionUrl";
import type { SessionSyncClient } from "./sync/wsClient";

interface SessionActionDeps {
  client: ForumClient;
  sync: MutableRefObject<SessionSyncClient | null>;
  confirmedTone: MutableRefObject<number>;
  latest: MutableRefObject<{ sessionId: string | null; snapshot: SessionSnapshot | null }>;
  setPending: Dispatch<SetStateAction<number>>;
  setSpeaking: Dispatch<SetStateAction<number>>;
  /** 지금 답하고 있는 질문. */
  setAnsweringId: Dispatch<SetStateAction<string | null>>;
  setNotice: Dispatch<SetStateAction<string | null>>;
  setToneLevel: Dispatch<SetStateAction<number>>;
  /** 새로 만든 포럼으로 들어간다. */
  enter: (next: SessionSnapshot) => void;
  reportError: (err: unknown) => void;
}

export function createSessionActions(deps: SessionActionDeps) {
  const {
    client,
    sync,
    confirmedTone,
    latest,
    setPending,
    setSpeaking,
    setAnsweringId,
    setNotice,
    setToneLevel,
    enter,
    reportError,
  } = deps;

  /** 서버를 부르는 모든 동작이 지나는 길: 진행 표시, 오류 안내, 결과 반영을 한 곳에서 한다. */
  async function run<T>(
    call: (sessionId: string) => Promise<T>,
    apply?: (result: T) => void,
    quiet = false,
  ): Promise<boolean> {
    const { sessionId } = latest.current;
    if (!sessionId) return false;
    if (!quiet) setPending((n) => n + 1);
    try {
      const result = await call(sessionId);
      // 기다리는 동안 다른 포럼으로 옮겼으면 그 화면에 섞지 않는다.
      if (latest.current.sessionId === sessionId) apply?.(result);
      return true;
    } catch (err) {
      if (latest.current.sessionId === sessionId) reportError(err);
      return false;
    } finally {
      if (!quiet) setPending((n) => n - 1);
    }
  }

  const toSnapshot = (next: SessionSnapshot) => sync.current?.applySnapshot(next);
  /** 연사가 말을 만드는 요청. 기다리는 동안 무대 아래에 준비 중임을 알린다. */
  const speak =
    <T>(call: (sessionId: string) => Promise<T>) =>
    async (sessionId: string): Promise<T> => {
      setSpeaking((n) => n + 1);
      try {
        return await call(sessionId);
      } finally {
        setSpeaking((n) => n - 1);
      }
    };
  /** 여러 요청을 차례로 보낸다. 하나가 실패해도 앞서 반영된 서버 상태는 화면에 남긴다. */
  const follow = async (
    sessionId: string,
    calls: readonly ((sessionId: string) => Promise<SessionSnapshot>)[],
  ): Promise<void> => {
    for (const call of calls) {
      const next = await call(sessionId);
      if (latest.current.sessionId === sessionId) toSnapshot(next);
    }
  };
  const step = speak((sessionId) => client.stepSession(sessionId));
  type Plan = (session: SessionSnapshot["session"]) => readonly PlaybackStep[];
  const change = (plan: Plan) =>
    (latest.current.snapshot ? plan(latest.current.snapshot.session) : []).map(
      (move) => (id: string) =>
        "mode" in move
          ? client.setControlMode(id, move.mode)
          : client.sendIntervention(id, { kind: move.signal }),
    );
  const toBoard = (item: QaBoardItem) => sync.current?.applyQaItem(item);
  const act = (call: (sessionId: string) => Promise<SessionSnapshot>) => run(call, toSnapshot);
  const ask = (call: (sessionId: string) => Promise<QaBoardItem>, quiet = false) =>
    run(call, toBoard, quiet);
  const requestAnswer = async (itemId: string): Promise<void> => {
    setAnsweringId(itemId);
    await ask(speak((id) => client.answerQaItem(id, itemId)));
    setAnsweringId((now) => (now === itemId ? null : now));
  };

  return {
    start: () => run((id) => follow(id, [...change(toPlay), client.startSession])),
    play: () => run((id) => follow(id, change(toPlay))),
    pause: () => run((id) => follow(id, change(toStop))),
    nextTurn: () => run((id) => follow(id, [...change(toSpeakOnce), step])),

    /** 서버는 논조를 현재 값에 더하므로, 마지막으로 확정한 값과의 차이만 보낸다. */
    async setTone(level: number): Promise<void> {
      const delta = level - confirmedTone.current;
      if (delta === 0) return;
      const { sessionId } = latest.current;
      confirmedTone.current = level;
      setToneLevel(level);
      const ok = await run(
        (id) => client.sendIntervention(id, { kind: "adjust_tone", tone_offset: delta }),
        toSnapshot,
        true,
      );
      if (!ok && latest.current.sessionId === sessionId) {
        confirmedTone.current -= delta;
        setToneLevel(confirmedTone.current);
      }
    },

    async direct(command: StageCommand): Promise<void> {
      const session = latest.current.snapshot?.session;
      if (!session) return;
      if (session.status === "completed") {
        setNotice("이미 종료된 포럼이에요.");
        return;
      }
      const point = (id: string) => client.sendIntervention(id, toIntervention(command));
      // 재생 중이면 다음 차례에, 멈춰 있으면 바로 말한다.
      const now = isPlaying(session) ? [] : [step];
      await run((id) => follow(id, [...change(toSpeakOnce), point, ...now]));
    },

    summonGuest: () => act((id) => client.sendIntervention(id, { kind: "summon_guest" })),
    insertPhase: (stage: ForumStage, title: string) =>
      act((id) =>
        client.sendIntervention(id, {
          kind: "insert_phase",
          content: title,
          payload: {
            stage,
            title,
            purpose: "사회자 동적 삽입 단계",
            execution_mode: "interactive_debate",
            required_artifact: "debate_positions",
            allow_dynamic_next: true,
          },
        }),
      ),

    /** 적으면 등록하고 바로 답변을 받는다(FORUM-002). 답변하지 못해도 등록한 말은 남는다. */
    async say(prompt: string): Promise<boolean> {
      const kind = /[?？]\s*$/.test(prompt) ? "deeper_question" : "counter_opinion";
      let item: QaBoardItem | undefined;
      const registered = await ask(async (id) => {
        item = await client.submitQaItem(id, { kind, prompt });
        return item;
      });
      if (registered && item) void requestAnswer(item.id);
      return registered;
    },
    addContribution: (itemId: string, input: { kind: ContributionKind; body: string }) =>
      ask((id) => client.addQaContribution(id, itemId, input)),
    upvote: (itemId: string) => ask((id) => client.upvoteQaItem(id, itemId, { delta: 1 }), true),
    merge: (targetId: string, sourceId: string) =>
      ask((id) => client.mergeQaItems(id, targetId, sourceId)),
    defer: (itemId: string) => ask((id) => client.deferQaItem(id, itemId)),
    requestAnswer,

    async downloadMarkdown(): Promise<void> {
      await run(
        async (id) => saveMarkdown(id, await client.getProceedingsMarkdown(id)),
        undefined,
        true,
      );
    },
    async followUp(next: FollowUp): Promise<void> {
      await run((id) => client.createSpinOff(id, next), enter);
    },
  };
}
