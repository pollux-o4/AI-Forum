// 검증: FORUM-001, FORUM-002, TWIN-002, TWIN-003. 화면·서버·DB를 잇는 핵심 흐름만 둔다.
import { askFromLobby, expect, test } from "./forumApp";

test("forum_001 로비에서 물으면 스스로 끝까지 가고 결과를 연다", async ({ page, appUrl }) => {
  await page.goto(appUrl);
  await askFromLobby(page, "원격 근무는 계속될까?");
  await page.getByRole("button", { name: "결과 자세히 보기" }).click();
  const result = page.getByRole("dialog");
  await expect(result.getByRole("heading", { name: "정리된 쟁점" })).toBeVisible();
});

test.describe("진행 중인 포럼", () => {
  // 자동 진행이 검사 도중에 끝나지 않도록 느리게 둔다.
  test.use({ pace: "30s" });

  test("twin_002 연사를 다른 연사에게 끌어 놓으면 반론한다", async ({ forum }) => {
    await forum.pause();
    await forum.speaker("서도현").dragTo(forum.speaker("강태윤"), { steps: 8 });
    await expect(forum.stage).toContainText("서도현반론");
  });

  test("forum_001 twin_003 발언을 기다리는 동안에도 일시정지된다", async ({ forum }) => {
    // 응답을 붙잡아 '기다리는 중'을 시간에 기대지 않고 만든다.
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await forum.page.route("**/step", async (route) => {
      const response = await route.fetch();
      await held;
      await route.fulfill({ response });
    });
    await forum.button("다음 발언").click();
    await expect(forum.button("발언 준비 중…")).toBeVisible();
    await forum.pause();
    release();
    await expect(forum.button("다음 발언")).toBeEnabled();
    await expect(forum.button("재생")).toBeVisible();
  });

  test("forum_002 질문을 보내면 연사가 답한다", async ({ forum }) => {
    await forum.pause();
    await forum.say("야근이 늘면 결국 번아웃이 오지 않을까요?");
    const card = forum.question("야근이 늘면 결국");
    await expect(card).toContainText("답변 완료");
    await expect(forum.stage).toContainText("답변");
  });
});
