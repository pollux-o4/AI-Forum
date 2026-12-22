import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { UpvoteButton } from "./UpvoteButton";

const meta = {
  title: "조합/추천 버튼",
  component: UpvoteButton,
  args: { count: 14, disabled: false, onUpvote: fn() },
} satisfies Meta<typeof UpvoteButton>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const Disabled: Story = { name: "쓸 수 없음", args: { disabled: true } };
export const Combo: Story = {
  name: "연속 추천",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.dblClick(canvas.getByRole("button", { name: "추천 14" }));
    await expect(args.onUpvote).toHaveBeenCalledTimes(2);
    await expect(canvas.getByText("2연속!")).toBeInTheDocument();
  },
};
