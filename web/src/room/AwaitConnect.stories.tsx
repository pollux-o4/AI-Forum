import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { AwaitConnect } from "./AwaitConnect";

const meta = {
  title: "방/연결 대기",
  component: AwaitConnect,
  args: { ai: { id: "ai", name: "클로드", app: "claude", state: "new" }, onOpen: fn() },
} satisfies Meta<typeof AwaitConnect>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "문장을 잃어버렸으면 다시 받는다",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "연결 문장 다시 받기" }));
    await expect(args.onOpen).toHaveBeenCalledOnce();
  },
};
