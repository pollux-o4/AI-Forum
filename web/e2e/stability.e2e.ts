// 검증: PERF-002. 시키지 않은 화면 이동이 없는지, 스크롤바가 자리를 차지하는 브라우저에서 확인한다.
import type { Locator } from "@playwright/test";
import { expect, test } from "./forumApp";

test.use({
  viewport: { width: 838, height: 900 },
  contextOptions: { reducedMotion: "reduce" },
  // 헤드리스는 스크롤바를 숨겨 이 문제를 보지 못한다.
  launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] },
  pace: "30s",
});

const spot = async (target: Locator) => {
  const box = await target.boundingBox();
  if (!box) throw new Error("화면에 없다");
  return { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width) };
};

test("perf_002 스크롤바가 생기고 사라져도 너비가 같다", async ({ forum }) => {
  const { page } = forum;
  const root = page.locator("html");
  const overflows = () => root.evaluate((node) => node.scrollHeight > node.clientHeight);
  const tabs = page.getByRole("tablist", { name: "포럼 내용" });

  await page.setViewportSize({ width: 1440, height: 820 });
  await page.getByRole("tab", { name: "기록" }).click();
  expect(await overflows(), "짧은 탭에는 스크롤이 없어야 비교가 된다").toBe(false);
  const short = await spot(tabs);
  await page.getByRole("tab", { name: "참여" }).click();
  await expect(page.getByRole("heading", { name: "질문이나 의견 보내기" })).toBeVisible();
  await page.getByText("진행 설정", { exact: true }).click();
  expect(await overflows(), "긴 탭에는 스크롤이 있어야 비교가 된다").toBe(true);
  expect(await spot(tabs)).toEqual(short);
});

test("perf_002 맨 아래에서 짧은 탭으로 바꿔도 탭이 제자리에 있다", async ({ forum }) => {
  const { page } = forum;
  const tabs = page.getByRole("tablist", { name: "포럼 내용" });
  await page.getByRole("tab", { name: "참여" }).click();
  await expect(page.getByRole("heading", { name: "질문이나 의견 보내기" })).toBeVisible();
  await page.getByText("진행 설정", { exact: true }).click();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  // 머리글에 가려 누를 수 없는 곳까지 내려갔으면 탭이 보이는 만큼만 올린다.
  await tabs.evaluate((node) => window.scrollBy(0, node.getBoundingClientRect().top - 80));
  const before = await spot(tabs);
  await page.getByRole("tab", { name: "기록" }).click();
  expect(await spot(tabs)).toEqual(before);
});

test("perf_002 창이 열린 동안 뒤 화면은 움직이지 않는다", async ({ forum }) => {
  const { page } = forum;
  const stage = page.locator(".stage-host");
  const before = await spot(stage);
  await forum.button("이용 방법").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.mouse.move(5, 450);
  await page.mouse.wheel(0, 400);
  // 휠은 다음 프레임에 반영된다.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  expect(await spot(stage)).toEqual(before);
});

test("perf_002 짧은 발언으로 바뀌어도 아래 내용이 올라오지 않는다", async ({ forum }) => {
  const tabs = forum.page.getByRole("tablist", { name: "포럼 내용" });
  const speech = forum.stage.locator("[aria-live]");
  await forum.pause();
  let lowest = (await spot(tabs)).y;
  for (let turn = 0; turn < 5; turn += 1) {
    const said = await speech.textContent();
    await forum.button("다음 발언").click();
    await expect(speech).not.toHaveText(said ?? "");
    const { y } = await spot(tabs);
    expect(y).toBeGreaterThanOrEqual(lowest);
    lowest = y;
  }
});

test("perf_002 데이터가 늦게 와도 무대와 버튼이 제자리에 있다", async ({ forum }) => {
  const { page } = forum;
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/boot*", async (route) => {
    await held;
    await route.continue();
  });
  await page.reload();
  const places = async () => [
    await spot(page.locator(".stage-host")),
    await spot(page.getByRole("link", { name: "새로 시작" })),
  ];
  await expect(page.getByRole("link", { name: "새로 시작" })).toBeVisible();
  const before = await places();
  release();
  await expect(page.getByRole("tablist", { name: "포럼 내용" })).toBeVisible();
  expect(await places()).toEqual(before);
});

test("perf_002 로비의 목록이 늦게 와도 적는 곳이 제자리에 있다", async ({ page, appUrl }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/home", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(appUrl);
  const input = page.getByLabel("결정할 주제");
  const before = await spot(input);
  release();
  await expect(page.getByRole("link", { name: "내 AI 방 만들기" })).toBeVisible();
  expect(await spot(input)).toEqual(before);
});
