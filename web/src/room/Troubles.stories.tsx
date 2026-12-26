import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { pcOneLeft, pcStuck } from "../../scenarios/pcRoom";
import { Troubles } from "./Troubles";

const meta = {
  title: "방/답하지 못한 이유",
  component: Troubles,
  args: { ask: pcStuck.asks[0], busy: false, onRetry: fn() },
} satisfies Meta<typeof Troubles>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Stuck: Story = {
  name: "답할 AI가 없으면 같은 이유는 한 번만 말하고 다시 시도를 준다",
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getAllByText(/요청이 몰려/)).toHaveLength(1);
    await userEvent.click(canvas.getByRole("button", { name: "다시 시도" }));
    await expect(args.onRetry).toHaveBeenCalledOnce();
  },
};

export const OneLeft: Story = {
  name: "남은 AI가 이어서 한다",
  args: { ask: pcOneLeft.asks[0] },
};
