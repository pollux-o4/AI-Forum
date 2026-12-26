// 테스트마다 빈 포트와 새 DB로 앱을 띄운다. 순서와 병렬 실행에 영향받지 않는다.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { test as base, expect, type Page } from "@playwright/test";

const BINARY = path.resolve(import.meta.dirname, "../../bin/aiforum");

export async function launch(
  db: string,
  env?: NodeJS.ProcessEnv,
  pace = "1ms",
  flags: readonly string[] = [],
) {
  const app = spawn(BINARY, ["--addr", "127.0.0.1:0", "--pace", pace, "--db", db, ...flags], {
    stdio: ["ignore", "ignore", "pipe"],
    env: env ? { ...process.env, ...env } : process.env,
  });
  const exited = once(app, "exit");
  const log: string[] = [];
  const url = await new Promise<string>((resolve, reject) => {
    app.once("error", reject);
    app.once("exit", () => reject(new Error(`앱이 뜨지 않았다:\n${log.join("\n")}`)));
    createInterface({ input: app.stderr }).on("line", (line) => {
      log.push(line);
      const address = line.match(/listening on (\S+)$/)?.[1];
      if (address) resolve(`http://${address}`);
    });
  });
  const stop = async () => {
    app.kill();
    await exited;
  };
  return { url, log, stop };
}

/** 로비에서 질문을 적어 포럼을 연다. */
export async function askFromLobby(page: Page, topic: string) {
  await page.getByLabel("결정할 주제").fill(topic);
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "포럼 선택" })).toHaveText(topic);
}

/** 사용자가 보는 이름으로만 화면을 가리킨다. */
export class ForumPage {
  readonly stage;
  constructor(readonly page: Page) {
    this.stage = page.getByRole("region", { name: "발언과 진행" });
  }
  button(name: string) {
    return this.page.getByRole("button", { name, exact: true });
  }
  speaker(name: string) {
    return this.page.getByRole("button", { name: new RegExp(`^${name}, `) });
  }
  question(text: string) {
    return this.page
      .getByRole("region", { name: "질문과 의견" })
      .getByRole("listitem")
      .filter({ hasText: text })
      .first();
  }
  async pause() {
    await this.button("일시정지").click();
    await expect(this.button("재생")).toBeVisible();
  }
  /** 참여 탭에서 질문이나 의견을 보낸다. */
  async say(text: string) {
    await this.page.getByRole("tab", { name: "참여" }).click();
    await this.page.getByLabel("질문이나 의견").fill(text);
    await this.button("보내기").click();
  }
}

export const test = base.extend<{ appUrl: string; forum: ForumPage; pace: string }>({
  pace: ["1ms", { option: true }],
  appUrl: async ({ pace }, use, testInfo) => {
    const dir = await mkdtemp(path.join(tmpdir(), "aiforum-e2e-"));
    const app = await launch(path.join(dir, "forum.db"), undefined, pace);
    await use(app.url);
    await app.stop();
    await rm(dir, { recursive: true });
    if (testInfo.status !== testInfo.expectedStatus) {
      await testInfo.attach("server.log", { body: app.log.join("\n") });
    }
  },
  forum: async ({ page, appUrl }, use) => {
    const crashes: string[] = [];
    page.on("pageerror", (error) => crashes.push(error.message));
    await page.goto(appUrl);
    await askFromLobby(page, "원격 근무는 계속될까?");
    await use(new ForumPage(page));
    expect(crashes, "화면에서 처리되지 않은 오류").toEqual([]);
  },
});

export { expect };
