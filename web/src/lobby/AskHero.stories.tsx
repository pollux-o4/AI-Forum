import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { starters } from "../../scenarios/moments";
import { AskHero } from "./AskHero";

const meta = {
  title: "로비/AskHero",
  component: AskHero,
  args: {
    starters,
    onAsk: fn(),
  },
} satisfies Meta<typeof AskHero>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "기본",
};
