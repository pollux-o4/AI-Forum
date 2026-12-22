import { defineConfig, devices } from "@playwright/test";

// 배포되는 바이너리를 그대로 띄워 누른다. 서버는 테스트마다 따로 뜬다(e2e/forumApp.ts).
export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // 흔들리는 테스트를 재시도로 가리지 않는다.
  retries: 0,
  timeout: 20_000,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { ...devices["Desktop Chrome"], locale: "ko-KR", trace: "retain-on-failure" },
});
