import path from "node:path";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          include: ["src/**/*.test.ts"],
          setupFiles: ["src/testSetup.ts"],
          sequence: { shuffle: true },
        },
      },
      {
        extends: ".storybook/vite.config.ts",
        plugins: [storybookTest({ configDir: path.join(import.meta.dirname, ".storybook") })],
        test: {
          name: "stories",
          browser: {
            enabled: true,
            headless: true,
            // 나타나는 도중의 흐린 글자를 접근성 위반으로 재지 않도록 움직임을 줄인다.
            provider: playwright({ contextOptions: { reducedMotion: "reduce", locale: "ko-KR" } }),
            instances: [{ browser: "chromium" }],
          },
        },
      },
    ],
  },
});
