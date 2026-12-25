// 검증: FORUM-010. 주소를 몰라도 찾아가고, 돌아오고, 지우는 흐름.
import { expect, test } from "./forumApp";

test("forum_010 로비에서 방을 만들고 로고로 돌아와 이어 가고 지운다", async ({ page, appUrl }) => {
  await page.goto(appUrl);
  await page.getByRole("link", { name: "내 AI 방 만들기" }).click();
  await page.getByRole("button", { name: "예시로 먼저 보기" }).click();
  await page.getByLabel("부탁할 일").fill("점심 메뉴를 골라 줘");
  await page.getByRole("button", { name: "묻기" }).click();
  await expect(page.getByRole("button", { name: "이대로 진행" })).toBeVisible();

  await page.getByRole("link", { name: /AI-Forum/ }).click();
  const first = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: /지우기$/ }) })
    .first();
  await expect(first).toContainText("내 답을 기다려요");
  await first.getByRole("link").click();
  await expect(page.getByRole("button", { name: "이대로 진행" })).toBeVisible();

  await page.goBack();
  await first.getByRole("button", { name: /지우기$/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "지우기" }).click();
  await expect(page.getByText("내 답을 기다려요")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("link", { name: "내 AI 방 만들기" })).toBeVisible();
  await expect(page.getByText("내 답을 기다려요")).toHaveCount(0);
});
