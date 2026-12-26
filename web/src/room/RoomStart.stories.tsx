import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { RoomStart } from "./RoomStart";

const meta = {
  title: "방/첫 화면",
  component: RoomStart,
  args: {
    busy: false,
    onCall: fn(),
    onExample: fn(),
  },
} satisfies Meta<typeof RoomStart>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "기본",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "내 AI 초대" }));
    await expect(args.onCall).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole("button", { name: "예시 체험" }));
    await expect(args.onExample).toHaveBeenCalledOnce();
  },
};

export const WithSignIn: Story = {
  name: "로그인 링크 포함",
  args: {
    signInHref: "/login?back=%2Froom",
  },
};

export const Busy: Story = {
  name: "불러오는 중",
  args: { busy: true },
};

export const OwnPc: Story = {
  name: "내 PC의 AI가 답할 때",
  args: { askHref: "/#new" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "질문하기" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "예시 체험" })).toBeNull();
  },
};
