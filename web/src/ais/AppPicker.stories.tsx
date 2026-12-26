import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { AppPicker } from "./AppPicker";

const meta = {
  title: "내 AI/앱 고르기",
  component: AppPicker,
  args: { busy: false, connected: [], onPick: fn() },
} satisfies Meta<typeof AppPicker>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Known: Story = {
  name: "아는 앱은 누르면 끝이다",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "피클" }));
    await expect(args.onPick).toHaveBeenCalledWith("피클", "pickle");
  },
};
export const Connected: Story = {
  name: "이미 연결한 앱은 빠진다",
  args: { connected: ["pickle"] },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: "피클" })).toBeNull();
  },
};
export const Named: Story = {
  name: "목록에 없으면 이름을 적는다",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "기타 AI" }));
    await userEvent.type(canvas.getByRole("textbox", { name: "AI 이름" }), "소라{Enter}");
    await expect(args.onPick).toHaveBeenCalledWith("소라", "other");
  },
};
