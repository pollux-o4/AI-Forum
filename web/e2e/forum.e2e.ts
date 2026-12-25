// 검증: FORUM-001, FORUM-002, TWIN-002. 화면·서버·DB를 잇는 핵심 흐름만 둔다. 세부 규칙은 단위 테스트가 맡는다.
import { expect, test } from "./forumApp";

const MAIN = "연봉을 올려 달라고 먼저";
const SIMILAR = "야근이 늘면 결국";

test("forum_001 새 포럼을 만들어 시작하면 첫 발언이 나온다", async ({ forum }) => {
  await forum.button("새로 시작").click();
  await forum.page.getByLabel("무엇을 이야기해 볼까요?").fill("원격 근무는 계속될까?");
  await forum.button("포럼 만들기").click();
  await expect(forum.page.getByRole("combobox", { name: "포럼 고르기" })).toHaveText(
    "원격 근무는 계속될까?",
  );
  await forum.start();
  await expect(forum.stage).toContainText("원격 근무는 계속될까?");
});

test("forum_001 시작만 누르면 스스로 끝까지 가고 결과를 연다", async ({ forum }) => {
  await forum.button("포럼 시작").click();
  await forum.button("토론 결과 보기").click();
  const result = forum.page.getByRole("dialog");
  await expect(result.getByRole("heading", { name: "합의한 점" })).toBeVisible();
});

test("twin_002 연사를 다른 연사에게 끌어 놓으면 반론한다", async ({ forum }) => {
  await forum.start();
  await forum.speaker("서도현").dragTo(forum.speaker("강태윤"), { steps: 8 });
  await expect(forum.stage).toContainText("서도현반론");
});

test("forum_001 발언을 기다리는 동안에도 일시정지된다", async ({ forum }) => {
  await forum.start();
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
  await forum.button("일시정지").click();
  await expect(forum.button("재개")).toBeVisible();
  release();
  await expect(forum.button("다음 발언")).toBeDisabled();
  await expect(forum.button("재개")).toBeVisible();
});

test("forum_002 합친 질문의 의견은 다시 열어도 남는다", async ({ forum }) => {
  const similar = forum.question(SIMILAR);
  await similar.getByRole("button", { name: "의견 보태기" }).click();
  await similar.getByRole("textbox").fill("우리 팀도 겪은 일입니다");
  await similar.getByRole("textbox").press("Enter");
  await expect(similar).toContainText("우리 팀도 겪은 일입니다");

  const main = forum.question(MAIN);
  await main.getByRole("button", { name: "더 보기" }).click();
  await main.getByRole("button", { name: "합치기" }).click();
  await main.getByRole("button", { name: new RegExp(SIMILAR) }).click();
  await expect(main).toContainText("비슷한 질문 1개 포함");
  await forum.page.reload();
  await expect(main).toContainText("우리 팀도 겪은 일입니다");
});

test("forum_002 답변 듣기를 누르면 연사가 답한다", async ({ forum }) => {
  await forum.start();
  const main = forum.question(MAIN);
  await main.getByRole("button", { name: "답변 듣기" }).click();
  await expect(main).toContainText("답변 완료");
  await expect(forum.stage).toContainText("답변");
});
