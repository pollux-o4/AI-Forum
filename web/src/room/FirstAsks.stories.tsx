import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { FirstAsks } from "./FirstAsks";

const meta = {
  title: "방/첫 요청 추천",
  component: FirstAsks,
  args: {
    together: true,
    topics: ["이번 주말에 뭐 하면 좋을까?", "여행 준비를 나눠서 해 줘"],
    onPick: fn(),
  },
} satisfies Meta<typeof FirstAsks>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Together: Story = {
  name: "함께 정할 때",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "이번 주말에 뭐 하면 좋을까?" }));
    await expect(args.onPick).toHaveBeenCalledWith("이번 주말에 뭐 하면 좋을까?");
  },
};

export const Alone: Story = {
  name: "혼자 있을 때",
  args: { together: false },
};
