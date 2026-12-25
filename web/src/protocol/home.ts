// 로비 계약 (FORUM-010). 순서와 내 차례는 서버가 정하고, 화면은 말로 옮기기만 한다.
import type { Account } from "./account";
import type { ForumSession, ForumStage, SessionStatus } from "./forum";
import { STAGE_LABELS } from "./labels";
import type { VenueTheme } from "./venue";

interface SpaceBase {
  id: string;
  title: string;
  /** 마지막으로 바뀐 때. */
  at: string;
  /** 내 답을 기다리는 일의 수. */
  yours?: number;
}
export interface ForumSpace extends SpaceBase {
  kind: "forum";
  status: SessionStatus;
  stage: ForumStage;
  venue: VenueTheme;
}
export interface RoomSpace extends SpaceBase {
  kind: "room";
  ais?: string[];
  /** 끝나지 않은 일의 수. */
  open?: number;
}
export interface AnalysisSpace extends SpaceBase {
  kind: "analysis";
  /** 추천한 대안. */
  pick?: string;
}
export type Space = ForumSpace | RoomSpace | AnalysisSpace;
export type SpaceKind = Space["kind"];

/** 바로 시작해 볼 고민. 연사와 첫 질문은 서버가 번호로 찾아 채운다. */
export interface Starter {
  id: string;
  title: string;
  topic: string;
  venue: VenueTheme;
}

/** 열어 둔 포럼을 목록의 한 줄로 줄인다. */
export const forumSpace = (session: ForumSession): ForumSpace => ({
  kind: "forum",
  id: session.id,
  title: session.topic,
  at: session.updated_at,
  status: session.status,
  stage: session.current_stage,
  venue: session.venue_theme ?? "hd2d_hall",
});

export interface Home {
  account: Account;
  starters: Starter[];
  spaces: Space[];
}

export const KIND_LABELS: Record<SpaceKind, string> = {
  forum: "포럼",
  room: "AI 방",
  analysis: "빠른 분석",
};

const FORUM_STATES: Record<SessionStatus, (stage: ForumStage) => string> = {
  draft: () => "시작 전",
  running: (stage) => `진행 중 · ${STAGE_LABELS[stage]}`,
  paused: (stage) => `멈춤 · ${STAGE_LABELS[stage]}`,
  completed: () => "결과 나옴",
};

/** 열어 보지 않고도 지금 어떤지 아는 한 마디. */
export function describeState(space: Space): string {
  if (space.yours) return `내 답을 기다려요 · ${space.yours}개`;
  switch (space.kind) {
    case "forum":
      return FORUM_STATES[space.status](space.stage);
    case "room":
      if (!space.ais?.length) return "AI를 불러 주세요";
      return space.open ? `${space.open}개 진행 중` : "쉬는 중";
    case "analysis":
      return space.pick ? `추천: ${space.pick}` : "결과 나옴";
  }
}
