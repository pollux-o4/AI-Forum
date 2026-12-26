// 검증: FORUM-010. 주소를 몰라도 찾아가고, 돌아오고, 지우는 흐름.
import { expect, test } from "./forumApp";

test("forum_010 로비에서 방을 만들고 로고로 돌아와 이어 가고 지운다", async ({ page, appUrl }) => {
  await page.goto(appUrl);
  await page.getByRole("link", { name: "내 AI 방 만들기" }).click();
  await page.getByRole("button", { name: "예시 체험" }).click();
  await page.getByLabel("요청 내용").fill("점심 메뉴를 골라 줘");
  await page.getByRole("button", { name: "논의 시작" }).click();
  await expect(page.getByRole("button", { name: "추천안으로 진행" })).toBeVisible();

  await page.getByRole("link", { name: /AI-Forum/ }).click();
  const first = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: /삭제$/ }) })
    .first();
  await expect(first).toContainText("확인 필요");
  await first.getByRole("link").click();
  await expect(page.getByRole("button", { name: "추천안으로 진행" })).toBeVisible();

  await page.goBack();
  await first.getByRole("button", { name: /삭제$/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "삭제" }).click();
  await expect(page.getByText("확인 필요")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("link", { name: "내 AI 방 만들기" })).toBeVisible();
  await expect(page.getByText("확인 필요")).toHaveCount(0);
});

test("forum_011 계정을 삭제하면 만든 것이 사라지고 새로 시작한다", async ({ page, appUrl }) => {
  await page.goto(`${appUrl}/room`);
  await page.getByRole("button", { name: "예시 체험" }).click();
  await expect(page.getByRole("textbox", { name: "요청 내용" })).toBeVisible();
  const room = page.url();

  await page.goto(`${appUrl}/login#delete`);
  const dialog = page.getByRole("dialog", { name: "계정 삭제" });
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "계정 삭제" }).click();
  await expect(page.getByText("계정을 삭제했어요.")).toBeVisible();
  await expect(page).toHaveURL(`${appUrl}/`);

  await page.goto(room);
  await expect(page.getByRole("button", { name: "예시 체험" })).toBeVisible();
});
