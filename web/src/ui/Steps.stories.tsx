import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Steps } from "./Steps";

const steps = ["개회", "발표", "토론", "질의응답"].map((title) => ({ id: title, title }));

const meta = {
  title: "부품/단계",
  component: Steps,
  args: { label: "진행 단계", steps, current: 1 },
} satisfies Meta<typeof Steps>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Middle: Story = {
  name: "진행 중",
  play: async ({ canvas }) => {
    const items = canvas.getAllByRole("listitem");
    await expect(items[0]).toHaveTextContent("완료");
    await expect(items[1]).toHaveAttribute("aria-current", "step");
  },
};
export const Before: Story = { name: "시작 전", args: { current: -1 } };
export const Finished: Story = { name: "모두 마침", args: { current: steps.length } };
export const Many: Story = {
  name: "단계가 많아짐",
  args: { steps: [...steps, ...steps].map((step, i) => ({ ...step, id: `${i}` })), current: 5 },
};
export const Unknown: Story = { name: "불러오는 중", args: { steps: [] } };
