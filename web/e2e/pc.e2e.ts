// 검증: FORUM-014. PC에 설치된 AI 자리에 정해진 답을 하는 프로그램을 놓고, 배포물로 질문부터 결과물까지 간다.
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, launch, test } from "./forumApp";

const scores = (score: number) =>
  ["c1", "c2"].map((id) => ({ criterion_id: id, score, reason: "" }));
const plan = (option_id: string, to: string) => ({
  option_id,
  to,
  title: "일정표 만들기",
  done_when: "이틀 일정이 있다",
});

/** 스키마에 있는 칸으로 어떤 일을 부탁받았는지 알아본다. 두 AI가 차례로 하는 첫 정리는 한도에 걸렸다며 거절한다. */
const CODEX = `#!/usr/bin/env node
const fs = require("node:fs");
const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
const { properties } = JSON.parse(fs.readFileSync(arg("--output-schema"), "utf8"));
const refused = __filename + ".refused";
const times = fs.existsSync(refused) ? fs.statSync(refused).size : 0;
if (properties.plans && times < 2) {
  fs.appendFileSync(refused, "x");
  console.log(JSON.stringify({ type: "error", message: "You have hit your usage limit." }));
  process.exit(1);
}
const answer = properties.ok ? { ok: true }
  : properties.plans ? ${JSON.stringify({
    gist: "수원으로 모였어요",
    caveats: [],
    criteria: ["비용", "이동"].map((name, i) => ({ id: `c${i + 1}`, name, weight: 1 })),
    options: [
      { id: "o1", title: "수원에서 하룻밤", summary: "가까워요", scores: scores(5) },
      { id: "o2", title: "인천에서 하룻밤", summary: "바다가 있어요", scores: scores(3) },
    ],
    plans: [plan("o1", "a1"), plan("o2", "a2")],
  })}
  : properties.files ? { blocked: false, gist: "이틀 일정을 만들었어요", body: "", evidence: [],
      files: [{ name: "일정표.md", content: "# 일정표\\n\\n## 토요일\\n\\n- 화성행궁" }] }
  : { pass: true, on: 0, gist: "수원이 가장 편해요", body: "", evidence: ["https://www.suwon.go.kr"] };
fs.writeFileSync(arg("-o"), JSON.stringify(answer));
`;

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test("forum_014 내 PC의 AI에게 묻고, 멈춘 곳에서 이어, 결과물을 저장한다", async ({ page }) => {
  const dir = await mkdtemp(path.join(tmpdir(), "aiforum-pc-"));
  const bin = path.join(dir, "bin");
  await mkdir(bin);
  await writeFile(path.join(bin, "codex"), CODEX);
  await chmod(path.join(bin, "codex"), 0o755);
  // 진짜 claude와 codex를 부르지 않게, 이 폴더와 node만 보인다.
  const PATH = [bin, path.dirname(process.execPath), "/usr/bin", "/bin"].join(path.delimiter);
  const app = await launch(path.join(dir, "forum.db"), { PATH }, "1ms", ["--personal"]);
  try {
    await page.goto(app.url);
    await expect(page.getByText("코덱스 준비됨 · 두 관점으로 답해요")).toBeVisible();
    await page.getByLabel("요청 내용").fill("부모님과 1박 2일. 운전은 짧게");
    await page.getByRole("button", { name: "시작", exact: true }).click();

    await expect(page.getByRole("heading", { name: "답을 받지 못했어요" })).toBeVisible();
    await page.getByRole("button", { name: "다시 시도" }).click();
    await page.getByRole("button", { name: "추천안으로 진행" }).click();

    await page.getByRole("button", { name: /일정표 열기/ }).click();
    await expect(page.getByRole("heading", { name: "토요일" })).toBeVisible();
    const [saved] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("link", { name: "파일로 저장" }).click(),
    ]);
    expect(saved.suggestedFilename()).toBe("일정표.md");
    expect(await readFile(await saved.path(), "utf8")).toContain("- 화성행궁");
    await page.getByRole("button", { name: "닫기" }).click();
    await page.getByRole("button", { name: "완료" }).click();
    await expect(page.getByRole("status")).toContainText("완료");
  } finally {
    await app.stop();
    await rm(dir, { recursive: true });
  }
});
