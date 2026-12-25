// 검증: FORUM-004, FORUM-005, FORUM-006. 다른 AI와 다른 사람이 같은 포럼에 들어오는 흐름.
import type { APIRequestContext } from "@playwright/test";
import { expect, test } from "./forumApp";

/** 사용자의 AI가 하듯 MCP 도구를 부른다. */
async function callTool<T>(request: APIRequestContext, url: string, name: string, args: object) {
  const response = await request.post(`${new URL(url).origin}/mcp`, {
    data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
  });
  const { result } = await response.json();
  expect(result.isError ?? false, JSON.stringify(result)).toBe(false);
  return result.structuredContent as T;
}

test("forum_005 초대한 AI가 무대에서 직접 말한다", async ({ forum, request }) => {
  const { page } = forum;
  await page.getByRole("tab", { name: "진행 도구" }).click();
  await forum.button("초대 문장 만들기").click();
  const sentence = await page.getByText(/초대 코드 \S+ 로/).innerText();
  const code = sentence.match(/초대 코드 (\S+) 로/)?.[1];
  const call = <T>(name: string, args: object) => callTool<T>(request, page.url(), name, args);

  const seat = await call<{ seat_key: string }>("join_room", { code, name: "내 AI" });
  await forum.start();
  await page.getByRole("switch", { name: "자동 진행" }).click();
  const ask = () =>
    call<{ waiting: boolean; turn_id: string }>("wait_turn", { seat_key: seat.seat_key });
  let turn = await ask();
  while (turn.waiting) turn = await ask();
  const body = "손님 AI가 직접 준비한 의견입니다.";
  await call("speak", { seat_key: seat.seat_key, turn_id: turn.turn_id, body });
  await page.getByRole("tab", { name: "발언 기록" }).click();
  await expect(page.getByRole("tabpanel")).toContainText(body);
});

test("forum_006 주소를 받은 사람은 구경만 한다", async ({ forum, browser }) => {
  const questions = forum.page.getByRole("region", { name: "청중 질문" }).getByRole("listitem");
  await expect(questions).not.toHaveCount(0);
  const count = await questions.count();
  await forum.start();
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(forum.page.url());
  await expect(visitor.getByText("구경하는 중입니다", { exact: false })).toBeVisible();
  const seen = visitor.getByRole("region", { name: "청중 질문" }).getByRole("listitem");
  await expect(seen).toHaveCount(count);
  await expect(visitor.getByRole("button", { name: "다음 발언" })).toHaveCount(0);
  await expect(visitor.getByRole("tab", { name: "진행 도구" })).toHaveCount(0);
});

test("forum_006 열쇠로 다른 기기에서 내 포럼을 이어 본다", async ({ forum, browser }) => {
  const topic = "원격 근무는 계속될까?";
  await forum.button("새로 시작").click();
  await forum.page.getByLabel("무엇을 이야기해 볼까요?").fill(topic);
  await forum.button("포럼 만들기").click();
  await expect(forum.page.getByRole("combobox", { name: "포럼 고르기" })).toHaveText(topic);
  const openKeys = async (page: typeof forum.page) => {
    await page.getByRole("button", { name: "이용 방법" }).click();
    await page.getByText("다른 기기에서 이어 쓰기").click();
  };
  await openKeys(forum.page);
  await forum.button("계정 열쇠 만들기").click();
  const key = await forum.page.locator("dialog p.select-all").last().innerText();

  const other = await (await browser.newContext()).newPage();
  await other.goto(new URL(forum.page.url()).origin);
  await openKeys(other);
  await other.getByLabel("가진 열쇠로 계정 열기").fill(key);
  await other.getByRole("button", { name: "열기", exact: true }).click();
  await expect(other.getByRole("combobox", { name: "포럼 고르기" })).toHaveText(topic);
});
