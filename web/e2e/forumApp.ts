// 테스트마다 빈 포트와 새 DB로 앱을 띄운다. 순서와 병렬 실행에 영향받지 않는다.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { test as base, expect, type Page } from "@playwright/test";

const BINARY = path.resolve(import.meta.dirname, "../../bin/aiforum");

export async function launch(db: string, env?: NodeJS.ProcessEnv) {
  const app = spawn(BINARY, ["--addr", "127.0.0.1:0", "--pace", "1ms", "--db", db], {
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
  await page.getByLabel("결정할 일").fill(topic);
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await page.getByRole("button", { name: "토론 시작" }).click();
  await expect(page.getByRole("combobox", { name: "포럼 고르기" })).toHaveText(topic);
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
    return this.page.getByRole("listitem").filter({ hasText: text }).first();
  }
  /** 한 발언씩 살펴보려고 자동 진행을 끄고 시작한다. */
  async start() {
    await this.page.getByRole("switch", { name: "자동 진행" }).click();
    await expect(this.page.getByRole("switch", { name: "자동 진행" })).not.toBeChecked();
    await this.button("포럼 시작").click();
    await expect(this.button("다음 발언")).toBeEnabled();
  }
}

export const test = base.extend<{ appUrl: string; forum: ForumPage }>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright는 첫 인자로 구조 분해만 받는다.
  appUrl: async ({}, use, testInfo) => {
    const dir = await mkdtemp(path.join(tmpdir(), "aiforum-e2e-"));
    const app = await launch(path.join(dir, "forum.db"));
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
    await page.goto(`${appUrl}/session`);
    await use(new ForumPage(page));
    expect(crashes, "화면에서 처리되지 않은 오류").toEqual([]);
  },
});

export { expect };
