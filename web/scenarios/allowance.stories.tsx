import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { ForumScenario } from "./ForumScenario";

const meta = {
  title: "상황/이용량",
  component: ForumScenario,
  parameters: { layout: "fullscreen", controls: { disable: true } },
  tags: ["!autodocs"],
} satisfies Meta<typeof ForumScenario>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Watching: Story = {
  name: "주소를 받았다 → 남의 포럼을 열면",
  args: { moment: "panel", watching: true },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/구경하는 중입니다/)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "다음 발언" })).toBeNull();
  },
};
