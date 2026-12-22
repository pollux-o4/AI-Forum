import type { StorybookConfig } from "@storybook/react-vite";

export default {
  stories: ["../src/**/*.stories.tsx", "../scenarios/**/*.stories.tsx"],
  addons: ["@storybook/addon-docs", "@storybook/addon-a11y", "@storybook/addon-vitest"],
  framework: {
    name: "@storybook/react-vite",
    // 앱의 설정에는 PWA와 Go 번들 출력이 있어 따로 둔다.
    options: { builder: { viteConfigPath: ".storybook/vite.config.ts" } },
  },
  // 쌓는 순서대로 보인다(ADR-0014).
  storySorts: [{ order: ["토대", "부품", "조합", "상황", ["진행", "참여", "문제"]] }],
  core: { disableTelemetry: true },
} satisfies StorybookConfig;
