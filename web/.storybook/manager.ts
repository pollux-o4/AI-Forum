import { addons } from "storybook/manager-api";
import { create } from "storybook/theming";

addons.setConfig({
  theme: create({
    base: "dark",
    brandTitle: "AI-Forum 화면 모음",
    appBg: "#0b0b0e",
    appContentBg: "#0b0b0e",
    appPreviewBg: "#0b0b0e",
    barBg: "#17171b",
    colorSecondary: "#c48a1c",
  }),
});
