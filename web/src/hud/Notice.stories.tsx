import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { Notice } from "./Notice";

const meta = {
  title: "조합/알림",
  component: Notice,
  args: { message: "이미 종료된 포럼이에요.", onClose: fn() },
} satisfies Meta<typeof Notice>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "기본",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "알림 닫기" }));
    await expect(args.onClose).toHaveBeenCalledOnce();
  },
};
export const Long: Story = {
  name: "긴 글",
  args: { message: "서버에 연결할 수 없어요. 네트워크 상태를 확인해 주세요. ".repeat(3).trim() },
};
