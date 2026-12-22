import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { renderVenuePreview } from "../stage/preview";
import { VenuePicker } from "./VenuePicker";

const meta = {
  title: "조합/무대 고르기",
  component: VenuePicker,
  args: {
    value: "hd2d_hall",
    renderPreview: async (venue) => renderVenuePreview(venue),
    onChange: fn(),
  },
} satisfies Meta<typeof VenuePicker>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "기본",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("radio", { name: /네온 포럼/ }));
    await expect(args.onChange).toHaveBeenCalledWith("cyber_neon");
  },
};
export const Loading: Story = {
  name: "그림을 그리는 중",
  args: { renderPreview: () => new Promise<string>(() => {}) },
};
