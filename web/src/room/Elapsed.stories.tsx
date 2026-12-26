import type { Meta, StoryObj } from "@storybook/react-vite";
import { Elapsed } from "./Elapsed";

const meta = { title: "방/지난 시간", component: Elapsed } satisfies Meta<typeof Elapsed>;
export default meta;

export const Running: StoryObj<typeof meta> = {
  name: "32초째",
  args: { since: new Date(Date.now() - 32_000).toISOString() },
};
