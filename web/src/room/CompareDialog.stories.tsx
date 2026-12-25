import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { sampleDecision } from "../../scenarios/roomViews";
import { CompareDialog } from "./CompareDialog";

const meta = {
  title: "방/안 비교 창",
  component: CompareDialog,
  tags: ["!autodocs"],
  args: {
    decision: sampleDecision,
    bestId: sampleDecision.recommended_id,
    busy: false,
    onChoose: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof CompareDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

export const PickOther: Story = {
  name: "추천이 아닌 안을 고르면",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /경주 1박 2일/ }));
    await expect(args.onChoose).toHaveBeenCalledWith("gyeongju");
  },
};
