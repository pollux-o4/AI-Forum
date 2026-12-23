import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { KeepAccount } from "../hud/KeepAccount";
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
    await userEvent.click(canvas.getByRole("button", { name: "내 AI 부르기" }));
    await expect(args.onCall).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole("button", { name: "예시로 먼저 보기" }));
    await expect(args.onExample).toHaveBeenCalledOnce();
  },
};

export const WithRestore: Story = {
  name: "다른 기기에서 열기 포함",
  args: {
    children: <KeepAccount methods={["kakao", "google"]} back="/room" />,
  },
};

export const Busy: Story = {
  name: "불러오는 중",
  args: { busy: true },
};
