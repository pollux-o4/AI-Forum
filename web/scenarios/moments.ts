// 녹화한 포럼 한 판에서 원하는 순간을 꺼낸다. 값을 지어내지 않고 잘라 쓰기만 한다.
import type { Point } from "../src/protocol/board";
import type {
  Decision,
  HigherOrderAnswer,
  QaBoardItem,
  SessionSnapshot,
  SessionStatus,
  StageEvent,
} from "../src/protocol/forum";
import type { Starter } from "../src/protocol/home";
import recording from "./recording.json";

interface Frame {
  status: SessionStatus;
  phase: number;
  stage: StageEvent["stage"];
  events: number;
  points: Point[];
  answered: string[];
}

const tape = recording as unknown as {
  starters: Starter[];
  draft: SessionSnapshot;
  last: SessionSnapshot;
  frames: Frame[];
  answer: HigherOrderAnswer;
  answerEvent: StageEvent;
};

const firstOf = (test: (frame: Frame) => boolean) => tape.frames.findIndex(test);

/** 이름 붙인 순간. 녹화를 새로 떠도 뜻이 같은 장면을 가리킨다. */
export const MOMENTS = {
  draft: 0,
  opening: firstOf((frame) => frame.events === 1),
  panel: firstOf((frame) => frame.stage === "panel"),
  debate: firstOf((frame) => frame.stage === "qa") - 1,
  audience: firstOf((frame) => frame.stage === "qa"),
  beforeEnd: tape.frames.length - 2,
  completed: tape.frames.length - 1,
} as const;
export type Moment = keyof typeof MOMENTS;

export const LAST_FRAME = tape.frames.length - 1;
export const { starters, answer, answerEvent } = tape;
/** 끝난 포럼의 비교 결과. */
export const decision = tape.last.proceedings?.decision as Decision;
export const questions: readonly QaBoardItem[] = (tape.last.qa_items ?? []).map(
  ({ answer: _, ...item }) => ({ ...item, status: "open" }),
);
export const events: readonly StageEvent[] = tape.last.stage_events ?? [];

export function frameAt(index: number): SessionSnapshot {
  const { draft, last } = tape;
  const frame = tape.frames[index];
  const done = frame.status === "completed";
  return structuredClone({
    ...draft,
    session: {
      ...draft.session,
      status: frame.status,
      current_phase_index: frame.phase,
      current_stage: frame.stage,
      proceedings: done ? last.proceedings : undefined,
    },
    points: frame.points,
    stage_events: events.slice(0, frame.events),
    qa_items:
      frame.stage === "qa"
        ? (last.qa_items ?? []).map((item) =>
            frame.answered.includes(item.id)
              ? item
              : { ...item, status: "open" as const, answer: undefined },
          )
        : [],
    proceedings: done ? last.proceedings : undefined,
  });
}

export const at = (moment: Moment): SessionSnapshot => frameAt(MOMENTS[moment]);
