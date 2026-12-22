import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import type {
  ContributionKind,
  ControlMode,
  ForumStage,
  InterventionKind,
  Participant,
  QaBoardItem,
  QuestionKind,
  SessionSnapshot,
  StageCommand,
  VenueTheme,
} from "./protocol/forum";
import { toIntervention } from "./sessionErrors";
import { saveMarkdown } from "./sessionUrl";
import type { createForumClient } from "./sync/forumClient";
import type { SessionSyncClient } from "./sync/wsClient";

interface NewForum {
  topic: string;
  presetId?: string;
  venueTheme: VenueTheme;
  participants: Participant[];
}

export type ForumClient = ReturnType<typeof createForumClient>;

interface SessionActionDeps {
  client: ForumClient;
  sync: MutableRefObject<SessionSyncClient | null>;
  confirmedTone: MutableRefObject<number>;
  latest: MutableRefObject<{ sessionId: string | null; snapshot: SessionSnapshot | null }>;
  setPending: Dispatch<SetStateAction<number>>;
  setSpeaking: Dispatch<SetStateAction<number>>;
  setNotice: Dispatch<SetStateAction<string | null>>;
  setToneLevel: Dispatch<SetStateAction<number>>;
  accept: (next: SessionSnapshot) => void;
  open: (id: string) => void;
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
    setNotice,
    setToneLevel,
    accept,
    open,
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
  const step = speak((sessionId) => client.stepSession(sessionId));
  /** 이어지는 요청이 실패해도 이미 반영된 서버 상태는 화면에 남긴다. */
  const thenStep = (sessionId: string, next: SessionSnapshot) => {
    if (latest.current.sessionId === sessionId) toSnapshot(next);
    return step(sessionId);
  };
  const toBoard = (item: QaBoardItem) => sync.current?.applyQaItem(item);
  const enter = (next: SessionSnapshot) => {
    accept(next);
    open(next.session.id);
  };
  const act = async (
    call: (sessionId: string) => Promise<SessionSnapshot>,
    quiet = false,
  ): Promise<boolean> => run(call, toSnapshot, quiet);
  const ask = async (
    call: (sessionId: string) => Promise<QaBoardItem>,
    quiet = false,
  ): Promise<void> => {
    await run(call, toBoard, quiet);
  };

  return {
    async createSession(input: NewForum): Promise<boolean> {
      setPending((n) => n + 1);
      try {
        enter(
          await client.createSession({
            preset_id: input.presetId,
            topic: input.topic,
            venue_theme: input.venueTheme,
            participants: input.participants,
          }),
        );
        return true;
      } catch (err) {
        reportError(err);
        return false;
      } finally {
        setPending((n) => n - 1);
      }
    },
    /** 직접 진행 방식이면 첫 발언까지 이어서, 누른 결과가 바로 무대에 보이게 한다. */
    start: () =>
      act(async (id) => {
        const started = await client.startSession(id);
        const manual = started.session.control_mode === "manual_intervention";
        return manual ? thenStep(id, started) : started;
      }),
    nextTurn: () => act(step),
    togglePause: () =>
      act((id) => {
        const paused = latest.current.snapshot?.session.status === "paused";
        return client.sendIntervention(id, { kind: paused ? "resume" : "pause" });
      }),
    setMode: (mode: ControlMode) => act((id) => client.setControlMode(id, mode)),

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
        setNotice("이미 끝난 포럼입니다.");
        return;
      }
      const speaksNow =
        session.status !== "paused" && session.control_mode === "manual_intervention";
      const sent = await act(async (id) => {
        const next = await client.sendIntervention(id, toIntervention(command));
        return speaksNow ? thenStep(id, next) : next;
      });
      if (sent && session.status === "paused") {
        setNotice("일시정지 중입니다. 재개하면 바로 발언합니다.");
      }
    },

    intervene: (kind: InterventionKind, content?: string) =>
      act((id) => client.sendIntervention(id, { kind, content })),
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

    submitQuestion: (input: { kind: QuestionKind; prompt: string; issueId?: string }) =>
      ask((id) =>
        client.submitQaItem(id, {
          kind: input.kind,
          prompt: input.prompt,
          issue_id: input.issueId,
        }),
      ),
    addContribution: (itemId: string, input: { kind: ContributionKind; body: string }) =>
      ask((id) => client.addQaContribution(id, itemId, input)),
    upvote: (itemId: string) => ask((id) => client.upvoteQaItem(id, itemId, { delta: 1 }), true),
    merge: (targetId: string, sourceId: string) =>
      ask((id) => client.mergeQaItems(id, targetId, sourceId)),
    defer: (itemId: string) => ask((id) => client.deferQaItem(id, itemId)),
    requestAnswer: (itemId: string) => ask(speak((id) => client.answerQaItem(id, itemId))),

    async downloadMarkdown(): Promise<void> {
      await run(
        async (id) => saveMarkdown(id, await client.getProceedingsMarkdown(id)),
        undefined,
        true,
      );
    },
    async spinOff(seedTopic: string): Promise<void> {
      await run((id) => client.createSpinOff(id, seedTopic), enter);
    },
  };
}
