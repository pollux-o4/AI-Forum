import { describe, expect, it } from "vitest";
import { calledIn } from "../protocol/calls";
import { describeVisits, nextVisit } from "../protocol/visits";
import { matchesOf, type Recipient, withoutCall } from "./recipients";

const ai = (name: string): Recipient => ({ id: name, name, away: false });
const ais = ["코덱스", "꼼꼼한 코덱스", "피클"].map(ai);

describe("forum_016 @로 부르기", () => {
  it.each([
    ["@피클 숙소 찾아 줘", "피클", "숙소 찾아 줘"],
    ["숙소 찾아 줘 @피클", "피클", "숙소 찾아 줘 "],
    ["@꼼꼼한 코덱스 봐 줘", "꼼꼼한 코덱스", "봐 줘"],
    ["@피클에게 맡길게", "피클", "@피클에게 맡길게"],
  ])("%s", (text, name, body) => {
    const called = calledIn(text, ais);
    expect(called?.name).toBe(name);
    expect(withoutCall(text, ais.find((item) => item.name === name) as Recipient)).toBe(body);
  });
  it("메일 주소와 모르는 이름은 부르는 말이 아니다", () => {
    expect(calledIn("me@피클 로 보내 줘", ais)).toBeUndefined();
    expect(calledIn("@뮤즈 안녕", ais)).toBeUndefined();
    expect(matchesOf("me@", ais)).toEqual([]);
    expect(matchesOf("이거 @코덱", ais)).toHaveLength(2);
  });
});

describe("forum_016 언제 오는지", () => {
  const now = Date.parse("2026-12-27T01:10:00Z");
  const seen_at = "2026-12-27T01:00:00Z";
  it("앞으로 올 때만 약속한다", () => {
    expect(nextVisit({ seen_at, every: 1800 }, now)).toMatch(/쯤$/);
    expect(nextVisit({ seen_at, every: 300 }, now)).toBeUndefined();
    expect(describeVisits({ seen_at }, now)).toBe("마지막 확인 10분 전");
    expect(describeVisits({}, now)).toBe("연결 대기 중");
  });
});
