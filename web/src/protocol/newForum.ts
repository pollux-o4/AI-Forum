// 포럼을 열 때 정하는 것. 고르지 않은 것은 여기서 채운다.
import type { Participant } from "./session";
import type { VenueTheme } from "./venue";

export type Speech = "hosted" | "demo";

export const TOPIC_LIMIT = 500;

/** 로비에서 적거나 고른 것. */
export interface FirstDraft {
  topic: string;
  id?: string;
  venue?: VenueTheme;
}

export interface NewForum {
  topic: string;
  /** 추천 주제를 고치지 않고 그대로 쓸 때. */
  starterId?: string;
  venueTheme: VenueTheme;
  /** 고르지 않으면 서버가 관점이 다른 연사들을 앉힌다. */
  participants?: Participant[];
  engine: Speech;
}

export const newForum = ({ topic, id, venue }: FirstDraft, hosted: boolean): NewForum => ({
  topic,
  starterId: id,
  venueTheme: venue ?? "hd2d_hall",
  engine: hosted ? "hosted" : "demo",
});
