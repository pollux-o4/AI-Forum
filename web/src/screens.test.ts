// 검증: FORUM-010
import * as fc from "fast-check";
import { expect, test } from "vitest";
import { backFrom, LOBBY, screenAt } from "./screens";

const back = (href: string) => backFrom(`?back=${encodeURIComponent(href)}`);

test("forum_010 로그인 뒤 어떤 주소를 줘도 이 사이트를 떠나지 않는다", () => {
  // 브라우저는 탭과 줄바꿈을 빼고 역슬래시를 슬래시로 읽는다. 그 글자만으로 주소를 지어 본다.
  const tricky = fc.string({
    unit: fc.constantFrom("/", "\\", "\t", "\n", ".", ":", "@", "a", "?", "#"),
  });
  const site = "https://forum.example";
  fc.assert(
    fc.property(tricky, (href) => new URL(back(href), `${site}/login`).origin === site),
    { numRuns: 2000, examples: [["/\t/a.a"], ["/\\a.a"], ["//a.a"], ["https://a.a"]] },
  );
});

test("forum_010 하던 곳으로 돌아가고, 모르면 로비로 간다", () => {
  expect(back("/session/abc?x=1#y")).toBe("/session/abc?x=1#y");
  expect(backFrom("")).toBe(LOBBY);
});

test("forum_010 앞부분만 같은 주소는 다른 화면이다", () => {
  expect(screenAt("/session/a").name).toBe("App");
  expect(screenAt("/sessions").name).toBe("LobbyApp");
});
