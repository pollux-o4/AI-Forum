// 검증: FORUM-008. 바뀐 요청만 받아도 화면은 통째로 받은 것과 같다. 임의 순서는 서버 쪽 속성 검사가 맡는다.
import { describe, expect, it } from "vitest";
import { type Ask, mergeRoom, type RoomView } from "./room";

const at = "2026-12-25T00:00:00Z";
const opinionAsk: Ask = { seq: 3, at, text: "어디로 갈까?", stage: "opinion", stage_at: at };
const closedAsk: Ask = { seq: 7, at, text: "일정 정리", stage: "closed", stage_at: at };
const shown = {
  room: { id: "room" },
  seq: 10,
  ais: [],
  asks: [opinionAsk, closedAsk],
  names: {},
  waits: {},
  due: {},
} as unknown as RoomView;

describe("forum_008 방 화면 갱신", () => {
  it("바뀐 요청만 바꾸고 나머지와 순서는 지킨다", () => {
    const moved = { ...opinionAsk, stage: "rebut" as const };
    const merged = mergeRoom(shown, { ...shown, seq: 11, since: 10, asks: [moved] });
    expect(merged).toEqual({ ...shown, seq: 11, asks: [moved, closedAsk] });
  });

  it("놓친 갱신이 있으면 통째로 다시 받는다", () => {
    expect(mergeRoom(shown, { ...shown, seq: 13, since: 12, asks: [] })).toBeNull();
    expect(mergeRoom(null, { ...shown, since: 10 })).toBeNull();
    expect(mergeRoom(null, shown)).toBe(shown);
  });
});
