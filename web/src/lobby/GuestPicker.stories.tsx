import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { myAis } from "../../scenarios/pcRoom";
import { GuestPicker } from "./GuestPicker";

const meta = {
  title: "로비/함께 부를 AI",
  component: GuestPicker,
  args: { ais: myAis, picked: [], now: Date.now(), led: true, onChange: fn() },
} satisfies Meta<typeof GuestPicker>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "아무도 고르지 않음",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "피클" }));
    await expect(args.onChange).toHaveBeenCalledWith([myAis[0].id]);
  },
};
export const Picked: Story = { name: "피클을 고름", args: { picked: [myAis[0].id] } };
