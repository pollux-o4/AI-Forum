import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { StageHint } from "./StageHint";

const meta = {
  title: "조합/StageHint",
  component: StageHint,
  args: { onClose: fn() },
} satisfies Meta<typeof StageHint>;
export default meta;

export const Default: StoryObj<typeof meta> = { name: "기본" };
