// 검증: TWIN-001. 누구나 읽고 조작할 수 있는지 휴대폰 크기에서 확인한다.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./forumApp";

test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  contextOptions: { reducedMotion: "reduce" },
});

test("twin_001 주요 화면에 접근성 위반이 없다", async ({ forum }) => {
  const violations = async () => {
    const { violations } = await new AxeBuilder({ page: forum.page }).analyze();
    return violations.map(({ id, nodes }) => `${id}: ${nodes.map((n) => n.target).join(", ")}`);
  };
  await forum.start();
  expect(await violations()).toEqual([]);
  // 새로 시작은 로비의 적는 곳으로 데려간다. 스크린 리더와 키보드가 바로 이어진다.
  await forum.page.getByRole("link", { name: "새로 시작" }).click();
  await expect(forum.page.getByRole("link", { name: "내 AI 방 만들기" })).toBeVisible();
  await expect(forum.page.getByLabel("결정할 일")).toBeFocused();
  expect(await violations()).toEqual([]);
  await forum.page.getByRole("link", { name: "계정", exact: true }).click();
  await expect(forum.page.getByRole("link", { name: "로그인하지 않고 계속하기" })).toBeVisible();
  expect(await violations()).toEqual([]);
});

test("twin_001 움직임 줄이기에서는 무대가 멈춰 있다", async ({ forum }) => {
  await forum.start();
  await expect(forum.speaker("서도현")).toBeVisible();
  const [first, later] = await forum.page.evaluate(async () => {
    const canvas = document.querySelector("canvas");
    if (!canvas) throw new Error("무대가 없다");
    const frames = async (count: number) => {
      for (let i = 0; i < count; i++) await new Promise(requestAnimationFrame);
    };
    await frames(30);
    const first = canvas.toDataURL();
    await frames(30);
    return [first, canvas.toDataURL()];
  });
  expect(later === first).toBe(true);
});

test("twin_001 방의 고르기 단계 화면에 접근성 위반과 가로 넘침이 없다", async ({
  page,
  appUrl,
}) => {
  await page.goto(`${appUrl}/room`);
  await page.getByRole("button", { name: "예시로 먼저 보기" }).click();
  await page.getByLabel("부탁할 일").fill("점심 메뉴를 골라 줘");
  await page.getByRole("button", { name: "묻기" }).click();
  await expect(page.getByRole("button", { name: "이대로 진행" })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.map(({ id, nodes }) => `${id}: ${nodes.map((n) => n.target).join(", ")}`),
  ).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
});

test("forum_006 첫 응답이 늦어도 계정은 하나만 열린다", async ({ page, appUrl }) => {
  await page.context().clearCookies();
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const asked: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/api/")) asked.push(pathname);
  });
  await page.route("**/api/home", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(appUrl);
  await expect(page.getByLabel("결정할 일")).toBeVisible();
  expect(asked).toEqual(["/api/home"]);
  release();
  await expect(page.getByRole("link", { name: "내 AI 방 만들기" })).toBeVisible();
  expect(asked).not.toContain("/api/account");
});
