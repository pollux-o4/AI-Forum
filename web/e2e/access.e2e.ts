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
  await forum.button("새로 시작").click();
  await expect(forum.button("포럼 만들기")).toBeVisible();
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
