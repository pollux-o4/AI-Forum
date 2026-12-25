// 검증: FORUM-004, FORUM-005, FORUM-006. 다른 AI와 다른 사람이 같은 포럼에 들어오는 흐름.
import type { APIRequestContext } from "@playwright/test";
import { askFromLobby, expect, test } from "./forumApp";

/** 사용자의 AI가 하듯 MCP 도구를 부른다. */
async function callTool<T>(request: APIRequestContext, url: string, name: string, args: object) {
  const response = await request.post(`${new URL(url).origin}/mcp`, {
    data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
  });
  const { result } = await response.json();
  expect(result.isError ?? false, JSON.stringify(result)).toBe(false);
  return result.structuredContent as T;
}

test.describe("초대한 AI", () => {
  test.use({ pace: "200ms" });

  test("forum_005 초대한 AI가 무대에서 직접 말한다", async ({ forum, request }) => {
    const { page } = forum;
    await page.getByRole("tab", { name: "참여" }).click();
    await page.getByText("진행 설정", { exact: true }).click();
    await forum.button("초대 문장 만들기").click();
    const sentence = await page.getByText(/초대 코드 \S+ 로/).innerText();
    const code = sentence.match(/초대 코드 (\S+) 로/)?.[1];
    const call = <T>(name: string, args: object) => callTool<T>(request, page.url(), name, args);

    const seat = await call<{ seat_key: string }>("join_room", { code, name: "내 AI" });
    const ask = () =>
      call<{ waiting: boolean; turn_id: string }>("wait_turn", { seat_key: seat.seat_key });
    let turn = await ask();
    while (turn.waiting) turn = await ask();
    const body = "손님 AI가 직접 준비한 의견입니다.";
    await call("speak", { seat_key: seat.seat_key, turn_id: turn.turn_id, body });
    await page.getByRole("tab", { name: "기록" }).click();
    await expect(page.getByRole("tabpanel")).toContainText(body);
  });
});

test.describe("관람자", () => {
  test.use({ pace: "30s" });

  test("forum_006 주소를 받은 사람은 구경만 한다", async ({ forum, browser }) => {
    const asked = "전기요금은 누가 내나요?";
    await forum.pause();
    await forum.say(asked);
    await expect(forum.question(asked)).toContainText("답변 완료");
    const visitor = await (await browser.newContext()).newPage();
    await visitor.goto(forum.page.url());
    await expect(visitor.getByText("관람 중이에요", { exact: false })).toBeVisible();
    await visitor.getByRole("tab", { name: "질문" }).click();
    await expect(visitor.getByRole("listitem").filter({ hasText: asked })).toBeVisible();
    await expect(visitor.getByLabel("질문이나 의견")).toHaveCount(0);
    await expect(visitor.getByRole("button", { name: "다음 발언" })).toHaveCount(0);
    await expect(visitor.getByRole("tab", { name: "참여" })).toHaveCount(0);
  });
});

test("forum_006 열쇠로 다른 기기에서 내 포럼을 이어 본다", async ({ page, appUrl, browser }) => {
  const topic = "원격 근무는 계속될까?";
  await page.goto(appUrl);
  await askFromLobby(page, topic);
  await page.getByRole("link", { name: "계정", exact: true }).click();
  await page.getByRole("button", { name: "복구 코드 발급" }).click();
  const key = await page.locator("p.select-all").innerText();

  const other = await (await browser.newContext()).newPage();
  await other.goto(`${appUrl}/login`);
  await other.getByLabel("복구 코드 입력").fill(key);
  await other.getByRole("button", { name: "로그인", exact: true }).click();
  await other.getByRole("link", { name: topic }).click();
  await expect(other.getByRole("combobox", { name: "포럼 선택" })).toHaveText(topic);
});
